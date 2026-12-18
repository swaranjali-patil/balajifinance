import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  computeGatewaySignature,
  verifyGatewaySignature,
  verifyWebhookSignature,
} from "../lib/payments/paymentUtils.js";

const secret = "test_rzp_secret_123";
const sig = computeGatewaySignature("order_abc", "pay_xyz", secret);
assert.equal(verifyGatewaySignature("order_abc", "pay_xyz", sig, secret), true);
assert.equal(
  verifyGatewaySignature("order_abc", "pay_tampered", sig, secret),
  false,
);
assert.equal(verifyGatewaySignature("order_abc", "pay_xyz", "deadbeef", secret), false);

const webhookBody = JSON.stringify({ event: "payment.captured", payload: {} });
const webhookSig = crypto
  .createHmac("sha256", "wh_sec")
  .update(webhookBody)
  .digest("hex");
assert.equal(verifyWebhookSignature(webhookBody, webhookSig, "wh_sec"), true);
assert.equal(verifyWebhookSignature(webhookBody, "bad", "wh_sec"), false);
assert.equal(verifyWebhookSignature(webhookBody, `${webhookSig}zz`, "wh_sec"), false);

console.log("Payment gateway signature tests passed");
