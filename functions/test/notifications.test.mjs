import assert from "node:assert/strict";
import crypto from "node:crypto";
import { isUninstallTokenError } from "../lib/notifications/fcmNotifier.js";
import {
  WHATSAPP_TEMPLATES,
  buildOverduePenaltyReminderPayload,
  buildPreDueReminderPayload,
  extractWebhookEvents,
  normalizeWhatsAppPhone,
  verifyWhatsAppWebhookSignature,
} from "../lib/notifications/whatsappUtils.js";

assert.equal(
  isUninstallTokenError("messaging/registration-token-not-registered"),
  true,
);
assert.equal(
  isUninstallTokenError("messaging/invalid-registration-token"),
  true,
);
assert.equal(isUninstallTokenError("messaging/internal-error"), false);
assert.equal(isUninstallTokenError(undefined), false);

assert.equal(normalizeWhatsAppPhone("9876543210"), "919876543210");
assert.equal(normalizeWhatsAppPhone("+91 98765-43210"), "919876543210");
assert.equal(normalizeWhatsAppPhone("12345"), "");

const preDue = buildPreDueReminderPayload({
  borrowerName: "रमेश पाटील",
  emiIndex: 2,
  totalEmis: 10,
  dueDateIso: "2026-12-19",
  daysUntilDue: 2,
  installmentPaise: 250000,
  supportPhone: "9999999999",
});
assert.equal(preDue.templateName, WHATSAPP_TEMPLATES.preDue.name);
assert.deepEqual(preDue.params, [
  "रमेश पाटील",
  "3/10",
  "2 दिवसांत देय",
  "19-12-2026",
  "₹2,500",
  "9999999999",
]);
assert.match(preDue.text, /19-12-2026/);
assert.match(preDue.text, /₹2,500/);

const overdue = buildOverduePenaltyReminderPayload({
  borrowerName: "रमेश पाटील",
  emiIndex: 2,
  totalEmis: 10,
  dueDateIso: "2026-12-15",
  installmentPaise: 250000,
  penaltyPaise: 25000,
  dailyPenaltyPaise: 25000,
  penaltyDays: 1,
  supportPhone: "9999999999",
});
assert.equal(overdue.templateName, WHATSAPP_TEMPLATES.overduePenalty.name);
assert.equal(overdue.params.length, 7);
assert.equal(overdue.params[5], "₹2,750");
assert.match(overdue.text, /24 तासांनंतरही थकीत/);

const body = JSON.stringify({ entry: [] });
const sig = `sha256=${crypto.createHmac("sha256", "sec").update(body).digest("hex")}`;
assert.equal(verifyWhatsAppWebhookSignature(body, sig, "sec"), true);
assert.equal(verifyWhatsAppWebhookSignature(body, "sha256=dead", "sec"), false);

const parsed = extractWebhookEvents({
  entry: [
    {
      changes: [
        {
          value: {
            statuses: [
              { id: "wamid.123", recipient_id: "919876543210", status: "delivered" },
            ],
            messages: [
              {
                id: "wamid.in1",
                from: "919876543210",
                timestamp: "1797480000",
                text: { body: "Paid via UPI" },
              },
            ],
          },
        },
      ],
    },
  ],
});
assert.equal(parsed.statuses.length, 1);
assert.equal(parsed.statuses[0].status, "delivered");
assert.equal(parsed.messages[0].text, "Paid via UPI");

console.log("FCM & WhatsApp notification helper tests passed");
