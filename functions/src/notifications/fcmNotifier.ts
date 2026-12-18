import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import {
  onDocumentCreated,
  onDocumentUpdated,
} from "firebase-functions/v2/firestore";

export const INVALID_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

export function isUninstallTokenError(code: string | undefined): boolean {
  return Boolean(code && INVALID_TOKEN_CODES.has(code));
}

export async function sendBorrowerNotification(
  db: Firestore,
  uid: string,
  title: string,
  body: string,
  data: Record<string, string> = {},
): Promise<{ sent: boolean; uninstalledDetected: boolean }> {
  const telemetryRef = db
    .collection("customers")
    .doc(uid)
    .collection("telemetry")
    .doc("app");
  const snap = await telemetryRef.get();
  const fcmToken = snap.data()?.fcmToken as string | undefined;

  if (!fcmToken) {
    return { sent: false, uninstalledDetected: false };
  }

  try {
    await getMessaging().send({
      token: fcmToken,
      notification: { title, body },
      data,
    });
    return { sent: true, uninstalledDetected: false };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (isUninstallTokenError(code)) {
      await telemetryRef.set(
        {
          installStatus: "uninstalled_or_revoked",
          tokenInvalidatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return { sent: false, uninstalledDetected: true };
    }
    console.warn(`[sendBorrowerNotification] uid=${uid} error:`, err);
    return { sent: false, uninstalledDetected: false };
  }
}

export const onEventCreatedNotify = onDocumentCreated(
  "events/{eventId}",
  async (event) => {
    const data = event.data?.data() as
      | { uid?: string; kind?: string; index?: number; amount?: number }
      | undefined;
    if (!data?.uid || typeof data.index !== "number") return;

    const amountInr = ((data.amount ?? 0) / 100).toFixed(0);
    const emiNum = data.index + 1;

    if (data.kind === "paid") {
      await sendBorrowerNotification(
        getFirestore(),
        data.uid,
        "EMI Payment Confirmed",
        `Received ₹${amountInr} for EMI #${emiNum}. Receipt is ready in your app.`,
        { type: "emi_paid", emi: String(emiNum) },
      );
    } else if (data.kind === "bounce") {
      await sendBorrowerNotification(
        getFirestore(),
        data.uid,
        "EMI Payment Returned",
        `EMI #${emiNum} (₹${amountInr}) returned. Pay within the grace window to avoid late fees.`,
        { type: "emi_bounce", emi: String(emiNum) },
      );
    }
  },
);

export const onTicketRepliedNotify = onDocumentUpdated(
  "tickets/{ticketId}",
  async (event) => {
    const before = event.data?.before.data() as { reply?: string } | undefined;
    const after = event.data?.after.data() as
      | { uid?: string; reply?: string }
      | undefined;
    if (!after?.uid || before?.reply || !after.reply) return;

    await sendBorrowerNotification(
      getFirestore(),
      after.uid,
      "Support Reply Received",
      after.reply.slice(0, 120),
      { type: "support_reply", ticketId: event.params.ticketId },
    );
  },
);
