import crypto from "node:crypto";

export const WHATSAPP_TEMPLATES = {
  preDue: {
    name: process.env.WHATSAPP_TEMPLATE_PRE_DUE || "kgn_balaji_emi_pre_reminder",
    category: "UTILITY",
    defaultLanguage: process.env.WHATSAPP_TEMPLATE_LANG || "mr",
  },
  overduePenalty: {
    name:
      process.env.WHATSAPP_TEMPLATE_OVERDUE ||
      "kgn_balaji_emi_overdue_penalty",
    category: "UTILITY",
    defaultLanguage: process.env.WHATSAPP_TEMPLATE_LANG || "mr",
  },
} as const;

export interface ParsedWebhookStatus {
  messageId: string;
  recipientId: string;
  status: string;
  errorMessage?: string;
}

export interface ParsedWebhookMessage {
  messageId: string;
  from: string;
  text: string;
  timestamp: string;
}

/**
 * Normalizes a borrower's Indian phone string into digits-only 91XXXXXXXXXX for WhatsApp API.
 */
export function normalizeWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length > 10) return `91${digits.slice(-10)}`;
  return "";
}

export function formatInrPlain(paise: number): string {
  const roundedInr = Math.round(Math.max(0, paise) / 100);
  return `₹${roundedInr.toLocaleString("en-IN")}`;
}

export function formatDateDdMmYyyy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function preDueTimingLabelMr(daysUntilDue: number): string {
  if (daysUntilDue <= 0) return "आज शेवटची तारीख";
  if (daysUntilDue === 1) return "उद्या देय";
  return `${daysUntilDue} दिवसांत देय`;
}

/**
 * Ordered parameters {{1}}..{{6}} and preview text for Meta template:
 * `kgn_balaji_emi_pre_reminder` (Category: UTILITY, Language: mr).
 */
export function buildPreDueReminderPayload(input: {
  borrowerName: string;
  emiIndex: number;
  totalEmis: number;
  dueDateIso: string;
  daysUntilDue: number;
  installmentPaise: number;
  supportPhone: string;
}): { templateName: string; params: string[]; text: string } {
  const name = input.borrowerName.trim() || "ग्राहक";
  const emiLabel = `${input.emiIndex + 1}/${Math.max(1, input.totalEmis)}`;
  const timingLabel = preDueTimingLabelMr(input.daysUntilDue);
  const dueDateLabel = formatDateDdMmYyyy(input.dueDateIso);
  const amountLabel = formatInrPlain(input.installmentPaise);
  const contactLabel = input.supportPhone.trim() || "KGN & Balaji Finance";

  const params = [
    name,
    emiLabel,
    timingLabel,
    dueDateLabel,
    amountLabel,
    contactLabel,
  ];
  const text = [
    `*KGN & Balaji Finance - हप्ता स्मरणपत्र*`,
    `नमस्कार *${name}*,`,
    `आपल्या आगामी EMI हप्त्याची माहिती खालीलप्रमाणे आहे:`,
    `• हप्ता क्रमांक : *${emiLabel}*`,
    `• देय स्थिती : *${timingLabel}*`,
    `• देय तारीख : *${dueDateLabel}*`,
    `• हप्ता रक्कम : *${amountLabel}*`,
    `कृपया वेळेवर हप्ता भरावा जेणेकरून विलंब शुल्क लागणार नाही.`,
    `मदतीसाठी संपर्क : ${contactLabel} वर कॉल करा.`,
  ].join("\n");
  return {
    templateName: WHATSAPP_TEMPLATES.preDue.name,
    params,
    text,
  };
}

/**
 * Ordered parameters {{1}}..{{7}} and preview text for Meta template:
 * `kgn_balaji_emi_overdue_penalty` (Category: UTILITY, Language: mr).
 */
export function buildOverduePenaltyReminderPayload(input: {
  borrowerName: string;
  emiIndex: number;
  totalEmis: number;
  dueDateIso: string;
  installmentPaise: number;
  penaltyPaise: number;
  dailyPenaltyPaise: number;
  penaltyDays: number;
  supportPhone: string;
}): { templateName: string; params: string[]; text: string } {
  const name = input.borrowerName.trim() || "ग्राहक";
  const emiLabel = `${input.emiIndex + 1}/${Math.max(1, input.totalEmis)}`;
  const dueDateLabel = formatDateDdMmYyyy(input.dueDateIso);
  const amountLabel = formatInrPlain(input.installmentPaise);
  const penaltyLabel =
    input.penaltyPaise > 0
      ? `${formatInrPlain(input.penaltyPaise)} (${input.penaltyDays} दिवस उशीर)`
      : `${formatInrPlain(0)} (उद्यापासून ${formatInrPlain(input.dailyPenaltyPaise)}/दिवस दंड)`;
  const totalLabel = formatInrPlain(input.installmentPaise + input.penaltyPaise);
  const contactLabel = input.supportPhone.trim() || "KGN & Balaji Finance";

  const params = [
    name,
    emiLabel,
    dueDateLabel,
    amountLabel,
    penaltyLabel,
    totalLabel,
    contactLabel,
  ];
  const text = [
    `*KGN & Balaji Finance - थकीत हप्ता व दंड सूचना*`,
    `महत्त्वाची सूचना *${name}*,`,
    `आपला हप्ता 24 तासांनंतरही थकीत आहे. तपशील खालीलप्रमाणे:`,
    `• हप्ता क्रमांक : *${emiLabel}*`,
    `• मूळ देय तारीख : *${dueDateLabel}*`,
    `• हप्ता रक्कम : *${amountLabel}*`,
    `• विलंब शुल्क : *${penaltyLabel}*`,
    `• *एकूण देय रक्कम : ${totalLabel}*`,
    `पुढील विलंब शुल्क टाळण्यासाठी व खाते सक्रिय राहण्यासाठी कृपया आजच रक्कम भरावी.`,
    `मदतीसाठी संपर्क : ${contactLabel} वर कॉल करा.`,
  ].join("\n");
  return {
    templateName: WHATSAPP_TEMPLATES.overduePenalty.name,
    params,
    text,
  };
}

/**
 * Verifies Meta's `X-Hub-Signature-256: sha256=<hmac>` header against raw body.
 */
export function verifyWhatsAppWebhookSignature(
  rawBody: string,
  headerSignature: string,
  appSecret: string,
): boolean {
  if (!appSecret || !headerSignature.startsWith("sha256=")) return false;
  const receivedHex = headerSignature.slice("sha256=".length).trim().toLowerCase();
  const expectedHex = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(receivedHex, "utf8");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function extractWebhookEvents(payload: unknown): {
  statuses: ParsedWebhookStatus[];
  messages: ParsedWebhookMessage[];
} {
  const statuses: ParsedWebhookStatus[] = [];
  const messages: ParsedWebhookMessage[] = [];
  if (!payload || typeof payload !== "object") return { statuses, messages };

  const entries = (payload as { entry?: unknown[] }).entry;
  if (!Array.isArray(entries)) return { statuses, messages };

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> }).value;
      if (!value || typeof value !== "object") continue;

      if (Array.isArray(value.statuses)) {
        for (const s of value.statuses) {
          if (!s || typeof s !== "object") continue;
          const obj = s as {
            id?: unknown;
            recipient_id?: unknown;
            status?: unknown;
            errors?: Array<{ message?: unknown; title?: unknown }>;
          };
          if (typeof obj.id === "string" && typeof obj.status === "string") {
            const firstErr = Array.isArray(obj.errors) ? obj.errors[0] : undefined;
            const errorMessage =
              typeof firstErr?.message === "string"
                ? firstErr.message
                : typeof firstErr?.title === "string"
                  ? firstErr.title
                  : undefined;
            statuses.push({
              messageId: obj.id,
              recipientId: String(obj.recipient_id ?? ""),
              status: obj.status,
              errorMessage,
            });
          }
        }
      }

      if (Array.isArray(value.messages)) {
        for (const m of value.messages) {
          if (!m || typeof m !== "object") continue;
          const obj = m as {
            id?: unknown;
            from?: unknown;
            timestamp?: unknown;
            text?: { body?: unknown };
          };
          if (typeof obj.id === "string" && typeof obj.from === "string") {
            messages.push({
              messageId: obj.id,
              from: obj.from,
              text: typeof obj.text?.body === "string" ? obj.text.body : "",
              timestamp: String(obj.timestamp ?? ""),
            });
          }
        }
      }
    }
  }
  return { statuses, messages };
}
