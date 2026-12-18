import assert from "node:assert/strict";
import crypto from "node:crypto";

const projectId = process.env.GCLOUD_PROJECT || "demo-balaji";
const fnBase = `http://127.0.0.1:5001/${projectId}/us-central1`;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8182";

async function jsonReq(url, body, headers = {}) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

// 1. Health endpoint
const health = await jsonReq(`${fnBase}/health`);
assert.equal(health.status, 200, JSON.stringify(health.json));
assert.equal(health.json.status, "ok");

// 2. Dove SMS OTP endpoint in emulator mode + cooldown check
const otpSend = await jsonReq(`${fnBase}/sendCustomerOtp`, {
  phone: "9876543210",
});
assert.equal(otpSend.status, 200, JSON.stringify(otpSend.json));
assert.equal(otpSend.json.ok, true);

const otpCooldown = await jsonReq(`${fnBase}/sendCustomerOtp`, {
  phone: "9876543210",
});
assert.equal(otpCooldown.status, 429);

const otpInvalid = await jsonReq(`${fnBase}/verifyCustomerOtp`, {
  phone: "9876543210",
  otp: "000000",
});
assert.equal(otpInvalid.status, 401);

// 3. Create authenticated borrower via Auth Emulator REST API
const signUp = await jsonReq(
  `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`,
  {
    email: "borrower@test.local",
    password: "password123",
    returnSecureToken: true,
  },
);
assert.equal(signUp.status, 200, JSON.stringify(signUp.json));
const uid = signUp.json.localId;
const idToken = signUp.json.idToken;
const bearer = { Authorization: `Bearer ${idToken}` };

// 4. Seed Red-Zone settings & weekly Rs 25,000 loan in Firestore Emulator (owner bypass)
const fsBase = `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents`;
const seedZones = await fetch(`${fsBase}/settings/riskZones`, {
  method: "PATCH",
  headers: {
    Authorization: "Bearer owner",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fields: {
      areas: {
        arrayValue: {
          values: [{ stringValue: "Sanjay Nagar" }],
        },
      },
    },
  }),
});
assert.equal(seedZones.status, 200);

const seedKycSandbox = await fetch(`${fsBase}/privateIntegrations/aadhaar_kyc`, {
  method: "PATCH",
  headers: {
    Authorization: "Bearer owner",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fields: {
      provider: { stringValue: "aadhaar_kyc" },
      mode: { stringValue: "sandbox" },
    },
  }),
});
assert.equal(seedKycSandbox.status, 200);

const seedLoan = await fetch(`${fsBase}/loans/L_FN_1`, {
  method: "PATCH",
  headers: {
    Authorization: "Bearer owner",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fields: {
      uid: { stringValue: uid },
      principal: { integerValue: "2500000" },
      graceDays: { integerValue: "1" },
      dailyPenaltyPaise: { integerValue: "25000" },
      rows: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  paid: { booleanValue: false },
                  date: { stringValue: "2099-01-10" },
                  amount: { integerValue: "250000" },
                },
              },
            },
          ],
        },
      },
    },
  }),
});
assert.equal(seedLoan.status, 200);

// 5. Payment Gateway: create order -> verify sandbox payment -> reject duplicate payment
const orderRes = await jsonReq(
  `${fnBase}/createPaymentOrder`,
  { loanId: "L_FN_1", index: 0 },
  bearer,
);
assert.equal(orderRes.status, 200, JSON.stringify(orderRes.json));
assert.equal(orderRes.json.amountPaise, 250000);
assert.equal(orderRes.json.sandbox, true);

const verifyPay = await jsonReq(
  `${fnBase}/verifyGatewayPayment`,
  {
    orderId: orderRes.json.orderId,
    paymentId: orderRes.json.sandboxHintPaymentId,
    signature: orderRes.json.sandboxHintSignature,
  },
  bearer,
);
assert.equal(verifyPay.status, 200, JSON.stringify(verifyPay.json));
assert.equal(verifyPay.json.ok, true);

const dupOrder = await jsonReq(
  `${fnBase}/createPaymentOrder`,
  { loanId: "L_FN_1", index: 0 },
  bearer,
);
assert.equal(dupOrder.status, 409);

// 6. Aadhaar Sandbox KYC OTP -> verify -> Red-Zone detection & customer auto-fill
const kycReq = await jsonReq(
  `${fnBase}/requestAadhaarOtp`,
  { aadhaarNumber: "111122229999" },
  bearer,
);
assert.equal(kycReq.status, 200, JSON.stringify(kycReq.json));

const kycVerify = await jsonReq(
  `${fnBase}/verifyAadhaarOtp`,
  { refId: kycReq.json.refId, otp: "123456" },
  bearer,
);
assert.equal(kycVerify.status, 200, JSON.stringify(kycVerify.json));
assert.deepEqual(kycVerify.json.redZoneMatched, ["Sanjay Nagar"]);

// 7. WhatsApp Cloud API Webhook verification handshake + signed status delivery
const waChallengeRes = await fetch(
  `${fnBase}/whatsappWebhook?hub.mode=subscribe&hub.verify_token=balaji-sandbox-verify-token&hub.challenge=123456`,
);
assert.equal(waChallengeRes.status, 200);
assert.equal(await waChallengeRes.text(), "123456");

const waChallengeBad = await fetch(
  `${fnBase}/whatsappWebhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123456`,
);
assert.equal(waChallengeBad.status, 403);

const waEventPayload = {
  entry: [
    {
      changes: [
        {
          value: {
            statuses: [
              { id: "wamid.test_1", recipient_id: "919876543210", status: "read" },
            ],
          },
        },
      ],
    },
  ],
};
const waRaw = JSON.stringify(waEventPayload);
const waSig = `sha256=${crypto.createHmac("sha256", "balaji-sandbox-app-secret").update(waRaw).digest("hex")}`;
const waWebhookRes = await jsonReq(`${fnBase}/whatsappWebhook`, waEventPayload, {
  "x-hub-signature-256": waSig,
});
assert.equal(waWebhookRes.status, 200, JSON.stringify(waWebhookRes.json));
assert.equal(waWebhookRes.json.processedStatuses, 1);

const waWebhookBadSig = await jsonReq(`${fnBase}/whatsappWebhook`, waEventPayload, {
  "x-hub-signature-256": "sha256=bad",
});
assert.equal(waWebhookBadSig.status, 401);

// 8. Super-Admin Firebase API Vault + Walk-In Aadhaar OTP auto-fill without mutating staff customer doc
const borrowerVaultDenied = await jsonReq(
  `${fnBase}/saveApiIntegration`,
  { provider: "aadhaar_kyc", mode: "sandbox", fields: { clientId: "x", clientSecret: "y" } },
  bearer,
);
assert.equal(borrowerVaultDenied.status, 403);

const borrowerWalkInDenied = await jsonReq(
  `${fnBase}/requestAadhaarOtp`,
  { aadhaarNumber: "111122229999", forWalkIn: true },
  bearer,
);
assert.equal(borrowerWalkInDenied.status, 403);

const adminSignUp = await jsonReq(
  `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`,
  {
    email: "vault-owner@test.local",
    password: "password123",
    returnSecureToken: true,
  },
);
assert.equal(adminSignUp.status, 200);
const adminUid = adminSignUp.json.localId;
const adminBearer = { Authorization: `Bearer ${adminSignUp.json.idToken}` };

const seedAdminRes = await fetch(`${fsBase}/admins/${adminUid}`, {
  method: "PATCH",
  headers: {
    Authorization: "Bearer owner",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fields: {
      active: { booleanValue: true },
      role: { stringValue: "super_admin" },
    },
  }),
});
assert.equal(seedAdminRes.status, 200);

const saveVaultRes = await jsonReq(
  `${fnBase}/saveApiIntegration`,
  {
    provider: "aadhaar_kyc",
    mode: "sandbox",
    fields: { clientId: "cf_id_9876", clientSecret: "cf_sec_5432" },
  },
  adminBearer,
);
assert.equal(saveVaultRes.status, 200, JSON.stringify(saveVaultRes.json));
assert.equal(saveVaultRes.json.summary.primaryPreview, "••••9876");

const walkInReq = await jsonReq(
  `${fnBase}/requestAadhaarOtp`,
  { aadhaarNumber: "111122229999", forWalkIn: true },
  adminBearer,
);
assert.equal(walkInReq.status, 200, JSON.stringify(walkInReq.json));

const walkInVerify = await jsonReq(
  `${fnBase}/verifyAadhaarOtp`,
  { refId: walkInReq.json.refId, otp: "123456" },
  adminBearer,
);
assert.equal(walkInVerify.status, 200, JSON.stringify(walkInVerify.json));
assert.equal(walkInVerify.json.forWalkIn, true);
assert.equal(walkInVerify.json.profile.aadhaarMasked, "XXXX-XXXX-9999");

// 9. Razorpay payment.failed webhook records bounce + pending admin freezeRequests alert (no blind freeze)
const saveRzpVaultRes = await jsonReq(
  `${fnBase}/saveApiIntegration`,
  {
    provider: "razorpay",
    mode: "sandbox",
    fields: {
      keyId: "rzp_test_123",
      keySecret: "rzp_sec_123",
      webhookSecret: "rzp_wh_test_123",
    },
  },
  adminBearer,
);
assert.equal(saveRzpVaultRes.status, 200, JSON.stringify(saveRzpVaultRes.json));

const seedFailLoan = await fetch(`${fsBase}/loans/L_FN_2`, {
  method: "PATCH",
  headers: {
    Authorization: "Bearer owner",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fields: {
      uid: { stringValue: uid },
      principal: { integerValue: "500000" },
      graceDays: { integerValue: "1" },
      dailyPenaltyPaise: { integerValue: "25000" },
      rows: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  paid: { booleanValue: false },
                  date: { stringValue: "2099-01-10" },
                  amount: { integerValue: "50000" },
                },
              },
            },
          ],
        },
      },
    },
  }),
});
assert.equal(seedFailLoan.status, 200);

const failOrderRes = await jsonReq(
  `${fnBase}/createPaymentOrder`,
  { loanId: "L_FN_2", index: 0 },
  bearer,
);
assert.equal(failOrderRes.status, 200, JSON.stringify(failOrderRes.json));

const rzpFailPayload = {
  event: "payment.failed",
  payload: {
    payment: {
      entity: {
        id: "pay_fail_1",
        order_id: failOrderRes.json.orderId,
      },
    },
  },
};
const rzpFailRaw = JSON.stringify(rzpFailPayload);
const rzpFailSig = crypto
  .createHmac("sha256", "rzp_wh_test_123")
  .update(rzpFailRaw)
  .digest("hex");
const rzpWebhookRes = await jsonReq(`${fnBase}/paymentWebhook`, rzpFailPayload, {
  "x-razorpay-signature": rzpFailSig,
});
assert.equal(rzpWebhookRes.status, 200, JSON.stringify(rzpWebhookRes.json));
assert.equal(rzpWebhookRes.json.received, true);

const freezeDocRes = await fetch(`${fsBase}/freezeRequests/L_FN_2_0`, {
  headers: { Authorization: "Bearer owner" },
});
assert.equal(freezeDocRes.status, 200);
const freezeDocJson = await freezeDocRes.json();
assert.equal(freezeDocJson.fields?.status?.stringValue, "pending");
assert.equal(
  freezeDocJson.fields?.reason?.stringValue,
  "EMI Payment / AutoPay Bounced",
);

console.log(
  "Multi-emulator Functions integration passed (health, OTP, payment gateway, duplicate guard, bounce freezeRequests alert, Aadhaar KYC, Red-Zone, WhatsApp webhook & API vault)",
);
