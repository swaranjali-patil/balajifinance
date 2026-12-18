import { FieldValue, type Firestore } from "firebase-admin/firestore";

export type LedgerEventKind = "paid" | "bounce";

export interface SettleInstallmentInput {
  loanId: string;
  index: number;
  kind: LedgerEventKind;
  actorUid: string;
  graceHours: number;
  paymentMode?: "cash" | "upi" | "autopay" | "cheque" | "gateway";
  referenceId?: string;
  penaltyPaise?: number;
}

/**
 * Atomic transaction helper for callable/webhook endpoints.
 * Writes an immutable audit event in `events/{loanId}_{index}_{kind}`.
 */
export async function recordInstallmentEventTx(
  db: Firestore,
  input: SettleInstallmentInput,
): Promise<{ eventId: string; amountPaise: number }> {
  const loanRef = db.collection("loans").doc(input.loanId);
  const eventId = `${input.loanId}_${input.index}_${input.kind}`;
  const eventRef = db.collection("events").doc(eventId);
  const paidRef = db.collection("events").doc(`${input.loanId}_${input.index}_paid`);

  let amountPaise = 0;

  await db.runTransaction(async (tx) => {
    const [loanSnap, existingPaidSnap, existingSameSnap] = await Promise.all([
      tx.get(loanRef),
      tx.get(paidRef),
      tx.get(eventRef),
    ]);

    if (!loanSnap.exists) {
      throw new Error(`Loan ${input.loanId} not found`);
    }
    if (existingPaidSnap.exists) {
      throw new Error(`Installment #${input.index + 1} is already settled`);
    }
    if (existingSameSnap.exists) {
      throw new Error(`Event ${eventId} already recorded`);
    }

    const loanData = loanSnap.data() as {
      uid: string;
      rows: Array<{ paid: boolean; date: string; amount: number }>;
    };
    const row = loanData.rows[input.index];
    if (!row) {
      throw new Error(`Invalid EMI index ${input.index}`);
    }

    amountPaise = row.amount;

    tx.create(eventRef, {
      loan: input.loanId,
      uid: loanData.uid,
      index: input.index,
      kind: input.kind,
      amount: row.amount,
      hours: input.graceHours,
      by: input.actorUid,
      created: FieldValue.serverTimestamp(),
      ...(input.paymentMode ? { mode: input.paymentMode } : {}),
      ...(input.referenceId ? { reference: input.referenceId } : {}),
      ...(typeof input.penaltyPaise === "number" && input.penaltyPaise > 0
        ? { penaltyPaise: input.penaltyPaise }
        : {}),
    });
  });

  return { eventId, amountPaise };
}
