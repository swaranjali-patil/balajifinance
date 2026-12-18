import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import {
  mintCustomerCustomTokenForPhone,
  processSendCustomerOtp,
  processVerifyCustomerOtp,
  readDoveConfigFromEnv,
  readOtpHmacSecret,
  type OtpChallengeRecord,
  type OtpChallengeStore,
} from "./otpService.js";

function applyCors(res: { set: (k: string, v: string) => void }): void {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
}

function createFirestoreOtpStore(db: Firestore): OtpChallengeStore {
  return {
    async getLastSentAt(normalizedPhone) {
      const snap = await db.collection("otpChallenges").doc(normalizedPhone).get();
      return snap.exists ? Number(snap.data()?.lastSentAt ?? 0) : 0;
    },
    async saveChallenge(normalizedPhone, record) {
      await db.collection("otpChallenges").doc(normalizedPhone).set(record);
    },
    async verifyAndConsume(normalizedPhone, evaluator) {
      const ref = db.collection("otpChallenges").doc(normalizedPhone);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const existing = snap.exists
          ? (snap.data() as OtpChallengeRecord)
          : null;
        const decision = evaluator(existing, Date.now());
        if (decision.nextRecord === null) {
          tx.delete(ref);
        } else if (decision.nextRecord) {
          tx.set(ref, decision.nextRecord);
        }
        return decision.outcome;
      });
    },
  };
}

export const sendCustomerOtp = onRequest(async (req, res) => {
  applyCors(res);
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const outcome = await processSendCustomerOtp({
    rawPhone: String(req.body?.phone ?? ""),
    store: createFirestoreOtpStore(getFirestore()),
    doveConfig: readDoveConfigFromEnv(),
    hmacSecret: readOtpHmacSecret(false),
    allowPreviewLog: process.env.FUNCTIONS_EMULATOR === "true",
  });
  res.status(outcome.status).json(outcome.body);
});

export const verifyCustomerOtp = onRequest(async (req, res) => {
  applyCors(res);
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const outcome = await processVerifyCustomerOtp({
    rawPhone: String(req.body?.phone ?? ""),
    rawOtp: String(req.body?.otp ?? ""),
    store: createFirestoreOtpStore(getFirestore()),
    hmacSecret: readOtpHmacSecret(false),
    mintCustomToken: (phone) =>
      mintCustomerCustomTokenForPhone(getAuth(), phone),
  });
  res.status(outcome.status).json(outcome.body);
});
