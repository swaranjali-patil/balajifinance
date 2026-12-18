import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { resolveWhatsAppConfig } from "../shared/integrationsVault.js";
import {
  WHATSAPP_TEMPLATES,
  extractWebhookEvents,
  normalizeWhatsAppPhone,
  verifyWhatsAppWebhookSignature,
} from "./whatsappUtils.js";

export interface WhatsAppSendResult {
  ok: boolean;
  sandbox?: boolean;
  skipped?: boolean;
  messageId?: string;
  reason?: string;
}

function isWhatsAppSandboxAllowed(): boolean {
  return (
    process.env.FUNCTIONS_EMULATOR === "true" ||
    process.env.WHATSAPP_MODE === "sandbox"
  );
}

function readWebhookVerifyToken(
  vaultVerifyToken: string,
  sandboxAllowed: boolean,
): string {
  if (vaultVerifyToken) return vaultVerifyToken;
  if (sandboxAllowed) {
    return (
      process.env.SANDBOX_WHATSAPP_VERIFY_TOKEN ??
      "balaji-sandbox-verify-token"
    );
  }
  return "";
}

function readWebhookAppSecret(
  vaultAppSecret: string,
  sandboxAllowed: boolean,
): string {
  if (vaultAppSecret) return vaultAppSecret;
  if (sandboxAllowed) {
    return (
      process.env.SANDBOX_WHATSAPP_APP_SECRET ?? "balaji-sandbox-app-secret"
    );
  }
  return "";
}

/**
 * Sends a pre-approved Meta WhatsApp Business Cloud API template message.
 * Reads credentials dynamically from Firestore `privateIntegrations/whatsapp` first,
 * falling back cleanly to `.env` or sandbox mode so daily collection sweeps never crash.
 */
export async function sendWhatsAppTemplateMessage(input: {
  toPhone: string;
  templateName: string;
  bodyParams: string[];
  languageCode?: string;
}): Promise<WhatsAppSendResult> {
  const to = normalizeWhatsAppPhone(input.toPhone);
  if (!to) {
    return { ok: false, skipped: true, reason: "INVALID_PHONE" };
  }

  const cfg = await resolveWhatsAppConfig(getFirestore());
  if (cfg.mode === "sandbox") {
    const fakeId = `wamid.sandbox_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    console.info(
      `[SANDBOX WHATSAPP] to=${to} template=${input.templateName} params=${JSON.stringify(input.bodyParams)} id=${fakeId}`,
    );
    return { ok: true, sandbox: true, messageId: fakeId };
  }

  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return {
      ok: false,
      skipped: true,
      reason: "WHATSAPP_CREDENTIALS_NOT_CONFIGURED",
    };
  }

  const languageCode =
    input.languageCode ?? WHATSAPP_TEMPLATES.preDue.defaultLanguage;
  const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.phoneNumberId)}/messages`;

  const res = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.accessToken}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: input.templateName,
        language: { code: languageCode },
        components: [
          {
            type: "body",
            parameters: input.bodyParams.map((text) => ({
              type: "text",
              text,
            })),
          },
        ],
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    const reason = data.error?.message ?? `HTTP_${res.status}`;
    console.warn(`[sendWhatsAppTemplateMessage] failed to=${to}:`, reason);
    return { ok: false, reason };
  }

  return {
    ok: true,
    messageId: data.messages?.[0]?.id,
  };
}

/**
 * Meta WhatsApp Business Cloud API Webhook (Verification handshake + delivery/reply events).
 * Configure this Cloud Function URL in Meta Developer Portal once templates are approved.
 */
export const whatsappWebhook = onRequest(async (req, res) => {
  const db = getFirestore();
  const cfg = await resolveWhatsAppConfig(db);
  const sandboxAllowed = isWhatsAppSandboxAllowed() || cfg.mode === "sandbox";

  if (req.method === "GET") {
    const mode = String(req.query["hub.mode"] ?? "");
    const verifyToken = String(req.query["hub.verify_token"] ?? "");
    const challenge = String(req.query["hub.challenge"] ?? "");
    const expectedToken = readWebhookVerifyToken(cfg.verifyToken, sandboxAllowed);

    if (
      mode === "subscribe" &&
      expectedToken &&
      verifyToken === expectedToken
    ) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).send("Verification failed");
    return;
  }

  if (req.method !== "POST") {
    res.status(405).send("Method not allowed");
    return;
  }

  const appSecret = readWebhookAppSecret(cfg.appSecret, sandboxAllowed);
  const sigHeader = String(req.headers["x-hub-signature-256"] ?? "");
  const rawBody = req.rawBody
    ? req.rawBody.toString("utf8")
    : JSON.stringify(req.body ?? {});

  if (!verifyWhatsAppWebhookSignature(rawBody, sigHeader, appSecret)) {
    res.status(401).json({ error: "Invalid WhatsApp webhook signature" });
    return;
  }

  const { statuses, messages } = extractWebhookEvents(req.body);

  for (const st of statuses) {
    const logQuery = await db
      .collection("reminderLogs")
      .where("messageId", "==", st.messageId)
      .limit(5)
      .get();

    for (const logDoc of logQuery.docs) {
      await logDoc.ref.set(
        {
          deliveryStatus: st.status,
          statusUpdatedAt: FieldValue.serverTimestamp(),
          ...(st.errorMessage ? { webhookError: st.errorMessage } : {}),
        },
        { merge: true },
      );
    }
  }

  for (const msg of messages) {
    const safeDocId =
      msg.messageId.replace(/[^a-zA-Z0-9._:-]/g, "_").slice(0, 120) ||
      `wa_${Date.now()}`;
    await db
      .collection("whatsappInbox")
      .doc(safeDocId)
      .set(
        {
          from: msg.from,
          text: msg.text,
          timestamp: msg.timestamp,
          receivedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
  }

  res.status(200).json({
    ok: true,
    processedStatuses: statuses.length,
    processedMessages: messages.length,
  });
});
