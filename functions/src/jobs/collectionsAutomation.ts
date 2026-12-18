import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { sendBorrowerNotification } from "../notifications/fcmNotifier.js";
import { sendWhatsAppTemplateMessage } from "../notifications/whatsappNotifier.js";
import {
  buildOverduePenaltyReminderPayload,
  buildPreDueReminderPayload,
  normalizeWhatsAppPhone,
} from "../notifications/whatsappUtils.js";
import {
  classifyInstallmentReminder,
  computeInstallmentPenalty,
} from "../shared/schedule.js";

export interface DelinquentRowReport {
  index: number;
  dueDate: string;
  installmentPaise: number;
  inGrace: boolean;
  penaltyDays: number;
  penaltyPaise: number;
}

export interface LoanDelinquencySummary {
  loanId: string;
  uid: string;
  graceCount: number;
  overdueCount: number;
  totalPenaltyPaise: number;
  rows: DelinquentRowReport[];
}

export function todayIstDate(now = new Date()): string {
  return now.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
}

export function evaluateLoanDelinquency(
  loanId: string,
  loanData: {
    uid: string;
    status?: string;
    graceDays?: number;
    dailyPenaltyPaise?: number;
    rows: Array<{ paid: boolean; date: string; amount: number }>;
  },
  paidKeys: Set<string>,
  asOfDateIst: string,
): LoanDelinquencySummary {
  const graceDays = loanData.graceDays ?? 1;
  const dailyPenaltyPaise = loanData.dailyPenaltyPaise ?? 25000;

  if (
    loanData.status === "pending_approval" ||
    loanData.status === "approved" ||
    loanData.status === "closed"
  ) {
    return {
      loanId,
      uid: loanData.uid,
      graceCount: 0,
      overdueCount: 0,
      totalPenaltyPaise: 0,
      rows: [],
    };
  }

  const flaggedRows: DelinquentRowReport[] = [];
  let graceCount = 0;
  let overdueCount = 0;
  let totalPenaltyPaise = 0;

  loanData.rows.forEach((row, index) => {
    const isPaid = row.paid || paidKeys.has(`${loanId}_${index}_paid`);
    const status = computeInstallmentPenalty(
      row.date,
      isPaid,
      asOfDateIst,
      graceDays,
      dailyPenaltyPaise,
    );
    if (status.inGrace) {
      graceCount += 1;
      flaggedRows.push({
        index,
        dueDate: row.date,
        installmentPaise: row.amount,
        inGrace: true,
        penaltyDays: 0,
        penaltyPaise: 0,
      });
    } else if (status.penaltyDays > 0) {
      overdueCount += 1;
      totalPenaltyPaise += status.penaltyPaise;
      flaggedRows.push({
        index,
        dueDate: row.date,
        installmentPaise: row.amount,
        inGrace: false,
        penaltyDays: status.penaltyDays,
        penaltyPaise: status.penaltyPaise,
      });
    }
  });

  return {
    loanId,
    uid: loanData.uid,
    graceCount,
    overdueCount,
    totalPenaltyPaise,
    rows: flaggedRows,
  };
}

export interface PreDueRowReport {
  index: number;
  dueDate: string;
  daysUntilDue: number;
  installmentPaise: number;
}

export interface LoanReminderEvaluation {
  preDueRows: PreDueRowReport[];
  overdueRows: DelinquentRowReport[];
}

export function evaluateLoanReminders(
  loanId: string,
  loanData: {
    status?: string;
    graceDays?: number;
    dailyPenaltyPaise?: number;
    rows: Array<{ paid: boolean; date: string; amount: number }>;
  },
  paidKeys: Set<string>,
  asOfDateIst: string,
): LoanReminderEvaluation {
  if (loanData.status === "pending_approval" || loanData.status === "closed") {
    return { preDueRows: [], overdueRows: [] };
  }

  const graceDays = loanData.graceDays ?? 1;
  const dailyPenaltyPaise = loanData.dailyPenaltyPaise ?? 25000;
  const preDueRows: PreDueRowReport[] = [];
  const overdueRows: DelinquentRowReport[] = [];

  loanData.rows.forEach((row, index) => {
    const isPaid = row.paid || paidKeys.has(`${loanId}_${index}_paid`);
    const match = classifyInstallmentReminder(
      row.date,
      isPaid,
      asOfDateIst,
      graceDays,
      dailyPenaltyPaise,
    );
    if (!match) return;

    if (match.stage === "pre_due") {
      preDueRows.push({
        index,
        dueDate: row.date,
        daysUntilDue: match.daysUntilDue,
        installmentPaise: row.amount,
      });
    } else {
      overdueRows.push({
        index,
        dueDate: row.date,
        installmentPaise: row.amount,
        inGrace: match.penalty.inGrace,
        penaltyDays: match.penalty.penaltyDays,
        penaltyPaise: match.penalty.penaltyPaise,
      });
    }
  });

  return { preDueRows, overdueRows };
}

/**
 * Scheduled daily sweep (08:30 AM IST):
 * 1. Sends pre-due WhatsApp + FCM reminders once daily starting 2 days before EMI due date.
 * 2. Evaluates 1-day grace & daily late fees after 24h and sends overdue + penalty WhatsApp + FCM alerts.
 * 3. Paid events (including manual Cash Overrides) automatically exclude settled EMIs.
 */
export const dailyCollectionsSweep = onSchedule(
  { schedule: "30 8 * * *", timeZone: "Asia/Kolkata", timeoutSeconds: 300 },
  async () => {
    const db = getFirestore();
    const asOfDate = todayIstDate();

    const [loansSnap, paidEventsSnap, companySnap] = await Promise.all([
      db.collection("loans").get(),
      db.collection("events").where("kind", "==", "paid").get(),
      db.collection("settings").doc("company").get(),
    ]);

    const supportPhone = String(companySnap.data()?.phone ?? "").trim();
    const paidKeys = new Set(paidEventsSnap.docs.map((d) => d.id));
    let batch = db.batch();
    let batchOps = 0;
    let flaggedCount = 0;

    for (const loanDoc of loansSnap.docs) {
      const loanData = loanDoc.data() as {
        uid: string;
        status?: string;
        graceDays?: number;
        dailyPenaltyPaise?: number;
        rows: Array<{ paid: boolean; date: string; amount: number }>;
      };
      const summary = evaluateLoanDelinquency(
        loanDoc.id,
        loanData,
        paidKeys,
        asOfDate,
      );

      if (summary.graceCount > 0 || summary.overdueCount > 0) {
        flaggedCount += 1;
        batch.set(
          db.collection("collectionAlerts").doc(loanDoc.id),
          {
            ...summary,
            asOfDate,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        batchOps += 1;
        if (batchOps >= 400) {
          await batch.commit();
          batch = db.batch();
          batchOps = 0;
        }
      }
    }

    if (batchOps > 0) {
      await batch.commit();
    }

    const customerCache = new Map<string, { name: string; phone: string }>();
    let remindersSentCount = 0;

    for (const loanDoc of loansSnap.docs) {
      const loanData = loanDoc.data() as {
        uid: string;
        status?: string;
        graceDays?: number;
        dailyPenaltyPaise?: number;
        rows: Array<{ paid: boolean; date: string; amount: number }>;
      };
      const { preDueRows, overdueRows } = evaluateLoanReminders(
        loanDoc.id,
        loanData,
        paidKeys,
        asOfDate,
      );
      if (preDueRows.length === 0 && overdueRows.length === 0) continue;

      let customer = customerCache.get(loanData.uid);
      if (!customer) {
        const custSnap = await db.collection("customers").doc(loanData.uid).get();
        customer = {
          name: String(custSnap.data()?.name ?? "Customer"),
          phone: String(custSnap.data()?.phone ?? ""),
        };
        customerCache.set(loanData.uid, customer);
      }

      const recipientPhone = normalizeWhatsAppPhone(customer.phone);
      const totalEmis = loanData.rows.length;
      const dailyPenaltyPaise = loanData.dailyPenaltyPaise ?? 25000;

      for (const row of preDueRows) {
        const logId = `${loanDoc.id}_${row.index}_pre_due_${asOfDate}`;
        const logRef = db.collection("reminderLogs").doc(logId);
        if ((await logRef.get()).exists) continue;

        const payload = buildPreDueReminderPayload({
          borrowerName: customer.name,
          emiIndex: row.index,
          totalEmis,
          dueDateIso: row.dueDate,
          daysUntilDue: row.daysUntilDue,
          installmentPaise: row.installmentPaise,
          supportPhone,
        });

        const fcmResult = await sendBorrowerNotification(
          db,
          loanData.uid,
          "Upcoming EMI Reminder",
          payload.text,
          {
            type: "pre_due_reminder",
            loanId: loanDoc.id,
            emi: String(row.index + 1),
          },
        );

        const waResult = await sendWhatsAppTemplateMessage({
          toPhone: customer.phone,
          templateName: payload.templateName,
          bodyParams: payload.params,
        });

        await logRef.set({
          loanId: loanDoc.id,
          uid: loanData.uid,
          index: row.index,
          stage: "pre_due",
          dateKey: asOfDate,
          channel: waResult.ok ? "whatsapp_api" : "fcm",
          templateName: payload.templateName,
          recipientPhone,
          deliveryStatus: waResult.ok
            ? waResult.sandbox
              ? "sandbox_sent"
              : "sent"
            : fcmResult.sent
              ? "fcm_only"
              : "not_delivered",
          ...(waResult.messageId ? { messageId: waResult.messageId } : {}),
          created: FieldValue.serverTimestamp(),
          by: "system",
        });
        remindersSentCount += 1;
      }

      for (const row of overdueRows) {
        const logId = `${loanDoc.id}_${row.index}_overdue_penalty_${asOfDate}`;
        const logRef = db.collection("reminderLogs").doc(logId);
        if ((await logRef.get()).exists) continue;

        const payload = buildOverduePenaltyReminderPayload({
          borrowerName: customer.name,
          emiIndex: row.index,
          totalEmis,
          dueDateIso: row.dueDate,
          installmentPaise: row.installmentPaise,
          penaltyPaise: row.penaltyPaise,
          dailyPenaltyPaise,
          penaltyDays: row.penaltyDays,
          supportPhone,
        });

        const fcmResult = await sendBorrowerNotification(
          db,
          loanData.uid,
          row.inGrace ? "EMI Grace Day Reminder" : "Overdue EMI & Penalty Alert",
          payload.text,
          {
            type: row.inGrace ? "grace_reminder" : "overdue_alert",
            loanId: loanDoc.id,
            emi: String(row.index + 1),
          },
        );

        const waResult = await sendWhatsAppTemplateMessage({
          toPhone: customer.phone,
          templateName: payload.templateName,
          bodyParams: payload.params,
        });

        await logRef.set({
          loanId: loanDoc.id,
          uid: loanData.uid,
          index: row.index,
          stage: "overdue_penalty",
          dateKey: asOfDate,
          channel: waResult.ok ? "whatsapp_api" : "fcm",
          templateName: payload.templateName,
          recipientPhone,
          deliveryStatus: waResult.ok
            ? waResult.sandbox
              ? "sandbox_sent"
              : "sent"
            : fcmResult.sent
              ? "fcm_only"
              : "not_delivered",
          ...(waResult.messageId ? { messageId: waResult.messageId } : {}),
          created: FieldValue.serverTimestamp(),
          by: "system",
        });
        remindersSentCount += 1;

        if (row.penaltyDays > 0) {
          const freezeRef = db
            .collection("freezeRequests")
            .doc(`${loanDoc.id}_${row.index}`);
          if (!(await freezeRef.get()).exists) {
            await freezeRef.set({
              loanId: loanDoc.id,
              uid: loanData.uid,
              index: row.index,
              amountPaise: row.installmentPaise,
              reason: `Overdue ${row.penaltyDays}d after grace`,
              status: "pending",
              created: FieldValue.serverTimestamp(),
              by: "system",
            });
          }
        }
      }
    }

    console.info(
      `[dailyCollectionsSweep] asOf=${asOfDate} loans=${loansSnap.size} flagged=${flaggedCount} reminders=${remindersSentCount}`,
    );
  },
);
