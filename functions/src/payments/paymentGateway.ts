import crypto from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { todayIstDate } from "../jobs/collectionsAutomation.js";
import { resolveRazorpayConfig } from "../shared/integrationsVault.js";
import { recordInstallmentEventTx } from "../shared/ledger.js";
import { computeInstallmentPenalty } from "../shared/schedule.js";
import {
  computeGatewaySignature,
  verifyGatewaySignature,
  verifyWebhookSignature,
} from "./paymentUtils.js";

function applyCors(res: { set: (k: string, v: string) => void }): void {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function isSandboxAllowed(): boolean {
  return (
    process.env.FUNCTIONS_EMULATOR === "true" ||
    process.env.PAYMENT_MODE === "sandbox"
  );
}

function readGatewaySecret(
  vaultSecret: string,
  sandboxAllowed: boolean,
): string {
  if (vaultSecret) return vaultSecret;
  if (!sandboxAllowed) {
    throw new Error("RAZORPAY_KEY_SECRET is not configured for live payments");
  }
  return process.env.SANDBOX_PAYMENT_SECRET ?? "balaji-sandbox-gateway-secret";
}

async function authenticateBearerUid(
  authHeader: string | undefined,
): Promise<string> {
  if (!authHeader?.startsWith("Bearer ")) {
    throw new Error("Missing Bearer token");
  }
  const decoded = await getAuth().verifyIdToken(authHeader.slice(7));
  return decoded.uid;
}

export const createPaymentOrder = onRequest(async (req, res) => {
  applyCors(res);
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let uid: string;
  try {
    uid = await authenticateBearerUid(req.headers.authorization);
  } catch {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const loanId = String(req.body?.loanId ?? "").trim();
  const index = Number(req.body?.index);
  if (!loanId || !Number.isInteger(index) || index < 0) {
    res.status(400).json({ error: "Valid loanId and installment index required" });
    return;
  }

  const db = getFirestore();
  const [loanSnap, paidSnap, settingsSnap] = await Promise.all([
    db.collection("loans").doc(loanId).get(),
    db.collection("events").doc(`${loanId}_${index}_paid`).get(),
    db.collection("settings").doc("collections").get(),
  ]);

  if (!loanSnap.exists) {
    res.status(404).json({ error: "Loan not found" });
    return;
  }

  const loanData = loanSnap.data() as {
    uid: string;
    graceDays?: number;
    dailyPenaltyPaise?: number;
    rows: Array<{ paid: boolean; date: string; amount: number }>;
  };

  if (loanData.uid !== uid) {
    res.status(403).json({ error: "Not authorized for this loan" });
    return;
  }

  const row = loanData.rows[index];
  if (!row) {
    res.status(400).json({ error: "Installment not found" });
    return;
  }
  if (row.paid || paidSnap.exists) {
    res.status(409).json({ error: "Installment is already paid" });
    return;
  }

  const settings = settingsSnap.data() as
    | { graceDays?: number; dailyPenaltyPaise?: number; hours?: number }
    | undefined;
  const graceDays = loanData.graceDays ?? settings?.graceDays ?? 1;
  const dailyPenaltyPaise =
    loanData.dailyPenaltyPaise ?? settings?.dailyPenaltyPaise ?? 25000;

  const penalty = computeInstallmentPenalty(
    row.date,
    false,
    todayIstDate(),
    graceDays,
    dailyPenaltyPaise,
  );
  const totalPaise = row.amount + penalty.penaltyPaise;

  const cfg = await resolveRazorpayConfig(db);
  const sandboxAllowed = isSandboxAllowed() || cfg.mode === "sandbox";
  const hasLiveRazorpay = Boolean(cfg.keyId && cfg.keySecret) && !sandboxAllowed;

  let orderId: string;
  let sandbox = false;
  let keyId = cfg.keyId;

  if (hasLiveRazorpay || (Boolean(cfg.keyId && cfg.keySecret) && cfg.mode === "live")) {
    const basicAuth = Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString(
      "base64",
    );
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: totalPaise,
        currency: "INR",
        receipt: `${loanId}_${index}`,
        notes: { loanId, index: String(index), uid },
      }),
    });
    if (!rzpRes.ok) {
      const errText = await rzpRes.text();
      console.error("Razorpay order creation failed:", errText);
      res.status(502).json({ error: "Payment gateway order creation failed" });
      return;
    }
    const rzpData = (await rzpRes.json()) as { id: string };
    orderId = rzpData.id;
  } else {
    if (!sandboxAllowed) {
      res
        .status(503)
        .json({ error: "Live payment gateway keys are not configured" });
      return;
    }
    sandbox = true;
    keyId = "rzp_test_sandbox";
    orderId = `sandbox_order_${crypto.randomBytes(8).toString("hex")}`;
  }

  await db.collection("paymentOrders").doc(orderId).set({
    orderId,
    uid,
    loanId,
    index,
    installmentPaise: row.amount,
    penaltyPaise: penalty.penaltyPaise,
    totalPaise,
    graceHours: settings?.hours ?? 24,
    status: "created",
    provider: sandbox ? "sandbox" : "razorpay",
    createdAt: FieldValue.serverTimestamp(),
  });

  res.status(200).json({
    orderId,
    amountPaise: totalPaise,
    installmentPaise: row.amount,
    penaltyPaise: penalty.penaltyPaise,
    currency: "INR",
    keyId,
    sandbox,
    ...(sandbox
      ? {
          sandboxHintSignature: computeGatewaySignature(
            orderId,
            `pay_${orderId}`,
            readGatewaySecret(cfg.keySecret, sandboxAllowed),
          ),
          sandboxHintPaymentId: `pay_${orderId}`,
        }
      : {}),
  });
});

export const verifyGatewayPayment = onRequest(async (req, res) => {
  applyCors(res);
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let uid: string;
  try {
    uid = await authenticateBearerUid(req.headers.authorization);
  } catch {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const orderId = String(req.body?.orderId ?? "").trim();
  const paymentId = String(req.body?.paymentId ?? "").trim();
  const signature = String(req.body?.signature ?? "").trim();
  if (!orderId || !paymentId || !signature) {
    res
      .status(400)
      .json({ error: "orderId, paymentId, and signature are required" });
    return;
  }

  const db = getFirestore();
  const orderRef = db.collection("paymentOrders").doc(orderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) {
    res.status(404).json({ error: "Payment order not found" });
    return;
  }

  const order = orderSnap.data() as {
    uid: string;
    loanId: string;
    index: number;
    penaltyPaise: number;
    graceHours: number;
    status: string;
    provider?: string;
  };
  if (order.uid !== uid) {
    res.status(403).json({ error: "Order does not belong to user" });
    return;
  }
  if (order.status === "paid") {
    res.status(200).json({ ok: true, alreadySettled: true });
    return;
  }
  const cfg = await resolveRazorpayConfig(db);
  const sandboxAllowed = isSandboxAllowed() || cfg.mode === "sandbox";
  if (order.provider === "sandbox" && !sandboxAllowed) {
    res
      .status(503)
      .json({ error: "Sandbox payment verification is disabled in live mode" });
    return;
  }

  let gatewaySecret: string;
  try {
    gatewaySecret = readGatewaySecret(cfg.keySecret, sandboxAllowed);
  } catch (err) {
    res.status(503).json({ error: (err as Error).message });
    return;
  }

  const valid = verifyGatewaySignature(
    orderId,
    paymentId,
    signature,
    gatewaySecret,
  );
  if (!valid) {
    res.status(400).json({ error: "Invalid payment signature" });
    return;
  }

  try {
    await recordInstallmentEventTx(db, {
      loanId: order.loanId,
      index: order.index,
      kind: "paid",
      actorUid: "gateway",
      graceHours: order.graceHours,
      paymentMode: "gateway",
      referenceId: paymentId,
      penaltyPaise: order.penaltyPaise,
    });
  } catch (err) {
    const message = (err as Error).message;
    if (!message.includes("already settled")) {
      res.status(400).json({ error: message });
      return;
    }
  }

  await orderRef.update({
    status: "paid",
    paymentId,
    paidAt: FieldValue.serverTimestamp(),
  });

  res.status(200).json({ ok: true, orderId, paymentId });
});

export const paymentWebhook = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("Method not allowed");
    return;
  }

  const db = getFirestore();
  const cfg = await resolveRazorpayConfig(db);
  const webhookSecret = cfg.webhookSecret;
  const sigHeader = String(req.headers["x-razorpay-signature"] ?? "");
  const rawBody = req.rawBody
    ? req.rawBody.toString("utf8")
    : JSON.stringify(req.body ?? {});

  if (!verifyWebhookSignature(rawBody, sigHeader, webhookSecret)) {
    res.status(401).json({ error: "Invalid webhook signature" });
    return;
  }

  const eventType = String(req.body?.event ?? "");
  const entity = req.body?.payload?.payment?.entity as
    | { id?: string; order_id?: string; amount?: number; currency?: string }
    | undefined;
  const orderId = entity?.order_id;
  const paymentId = entity?.id;

  if (!orderId || !paymentId) {
    res.status(200).json({ ignored: true });
    return;
  }

  const orderRef = db.collection("paymentOrders").doc(orderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) {
    res.status(200).json({ ignored: true });
    return;
  }

  const order = orderSnap.data() as {
    loanId: string;
    uid?: string;
    index: number;
    installmentPaise?: number;
    totalPaise?: number;
    penaltyPaise: number;
    graceHours: number;
    status: string;
  };

  if (
    eventType === "payment.captured" &&
    ((typeof entity.amount === "number" &&
      typeof order.totalPaise === "number" &&
      entity.amount !== order.totalPaise) ||
      (entity.currency && entity.currency !== "INR"))
  ) {
    res.status(400).json({ error: "Payment amount or currency mismatch" });
    return;
  }

  if (eventType === "payment.captured" && order.status !== "paid") {
    try {
      await recordInstallmentEventTx(db, {
        loanId: order.loanId,
        index: order.index,
        kind: "paid",
        actorUid: "webhook",
        graceHours: order.graceHours,
        paymentMode: "autopay",
        referenceId: paymentId,
        penaltyPaise: order.penaltyPaise,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("already settled")) {
        throw err;
      }
    }
    await orderRef.update({
      status: "paid",
      paymentId,
      paidAt: FieldValue.serverTimestamp(),
    });
  } else if (eventType === "payment.failed") {
    const paidSnap = await db
      .collection("events")
      .doc(`${order.loanId}_${order.index}_paid`)
      .get();
    if (!paidSnap.exists) {
      try {
        await recordInstallmentEventTx(db, {
          loanId: order.loanId,
          index: order.index,
          kind: "bounce",
          actorUid: "webhook",
          graceHours: order.graceHours,
          paymentMode: "autopay",
          referenceId: paymentId,
        });
      } catch {
        // Ignore if bounce already exists
      }
      const freezeRef = db
        .collection("freezeRequests")
        .doc(`${order.loanId}_${order.index}`);
      const existingFreeze = await freezeRef.get();
      if (!existingFreeze.exists) {
        await freezeRef.set({
          loanId: order.loanId,
          uid: order.uid ?? "",
          index: order.index,
          amountPaise: order.installmentPaise ?? 0,
          reason: "EMI Payment / AutoPay Bounced",
          status: "pending",
          created: FieldValue.serverTimestamp(),
          by: "webhook",
        });
      }
    }
  }

  res.status(200).json({ received: true });
});
