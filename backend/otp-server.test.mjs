import assert from "node:assert/strict";
import http from "node:http";
import { createOtpHttpServer } from "./otp-server.mjs";

const capturedRequests = [];
const mockDoveServer = http.createServer((req, res) => {
  const parsed = new URL(req.url, "http://127.0.0.1");
  capturedRequests.push(parsed);
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("success: sent 1 message");
});

await new Promise((resolve) => mockDoveServer.listen(0, "127.0.0.1", resolve));
const mockDovePort = mockDoveServer.address().port;

const unconfiguredServer = createOtpHttpServer({
  doveConfig: {
    baseUrl: `http://127.0.0.1:${mockDovePort}/submitsms.jsp`,
    username: "Experts",
    authKey: "TEST_DOVE_KEY",
    senderId: "EXTSKL",
    accUsage: "1",
    template: "Your Verification Code for login is {OTP}. - Expertskill Technology.",
  },
  minter: {
    ready: false,
    mode: "unconfigured",
    async mint() {
      throw new Error(
        "Firebase Service Account JSON is missing (cannot sign live Firestore login token)",
      );
    },
  },
  hmacSecret: "unit-test-hmac-secret",
  allowPreviewLog: false,
});

await new Promise((resolve) => unconfiguredServer.listen(0, "127.0.0.1", resolve));
const portA = unconfiguredServer.address().port;
const baseA = `http://127.0.0.1:${portA}`;

// 1. Health reports ready SMS without Firestore and reports unconfigured Firebase token
const healthRes = await fetch(`${baseA}/health`).then((r) => r.json());
assert.equal(healthRes.status, "ok");
assert.equal(healthRes.otpStorage, "memory");
assert.equal(healthRes.smsConfigured, true);
assert.equal(healthRes.firebaseTokenReady, false);

// 2. Send OTP dispatches Dove SMS directly and stores challenge in memory (not Firestore)
const sendRes = await fetch(`${baseA}/sendCustomerOtp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ phone: "9876543210" }),
});
assert.equal(sendRes.status, 200);
assert.equal(capturedRequests.length, 1);
const doveUrl = capturedRequests[0];
assert.equal(doveUrl.searchParams.get("user"), "Experts");
assert.equal(doveUrl.searchParams.get("key"), "TEST_DOVE_KEY");
assert.equal(doveUrl.searchParams.get("senderid"), "EXTSKL");
assert.equal(doveUrl.searchParams.get("mobile"), "+919876543210");
const otpMatch = (doveUrl.searchParams.get("message") ?? "").match(/\b(\d{6})\b/);
assert.ok(otpMatch, "Expected 6-digit OTP inside Dove SMS message");
const sentOtp = otpMatch[1];

// 3. Resend cooldown enforced in memory
const cooldownRes = await fetch(`${baseA}/sendCustomerOtp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ phone: "9876543210" }),
});
assert.equal(cooldownRes.status, 429);

// 4. Wrong OTP rejected
const wrongRes = await fetch(`${baseA}/verifyCustomerOtp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    phone: "9876543210",
    otp: sentOtp === "000000" ? "111111" : "000000",
  }),
});
assert.equal(wrongRes.status, 401);

// 5. Valid OTP returns 503 with clear explanation when Service Account JSON is absent
const missingCredRes = await fetch(`${baseA}/verifyCustomerOtp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ phone: "9876543210", otp: sentOtp }),
});
assert.equal(missingCredRes.status, 503);
const missingCredBody = await missingCredRes.json();
assert.match(missingCredBody.error, /serviceAccountKey\.json/);

unconfiguredServer.close();

// 6. Full verification flow succeeds when Service Account token minter is configured
const configuredServer = createOtpHttpServer({
  doveConfig: {
    baseUrl: `http://127.0.0.1:${mockDovePort}/submitsms.jsp`,
    username: "Experts",
    authKey: "TEST_DOVE_KEY",
    senderId: "EXTSKL",
    accUsage: "1",
    template: "Your Verification Code for login is {OTP}. - Expertskill Technology.",
  },
  minter: {
    ready: true,
    mode: "service_account",
    async mint(phone) {
      return { uid: "cust_uid_1", customToken: `tok_for_${phone}` };
    },
  },
  hmacSecret: "unit-test-hmac-secret",
  allowPreviewLog: false,
});

await new Promise((resolve) => configuredServer.listen(0, "127.0.0.1", resolve));
const baseB = `http://127.0.0.1:${configuredServer.address().port}`;

const send2 = await fetch(`${baseB}/balaji-finance-fbf9a/us-central1/sendCustomerOtp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ phone: "8766020070" }),
});
assert.equal(send2.status, 200);
const sentOtp2 = (capturedRequests[1].searchParams.get("message") ?? "").match(/\b(\d{6})\b/)[1];

const verify2 = await fetch(`${baseB}/balaji-finance-fbf9a/us-central1/verifyCustomerOtp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ phone: "8766020070", otp: sentOtp2 }),
});
assert.equal(verify2.status, 200);
const verifyBody = await verify2.json();
assert.equal(verifyBody.uid, "cust_uid_1");
assert.equal(verifyBody.phone, "+918766020070");
assert.equal(verifyBody.customToken, "tok_for_+918766020070");

// 7. QuickEKYC proxy endpoints forward generate-otp & submit-otp without CORS/Blaze
const mockQuickEkycServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  res.writeHead(200, { "Content-Type": "application/json" });
  if (req.url === "/api/v1/aadhaar-v2/generate-otp") {
    res.end(
      JSON.stringify({
        status_code: 200,
        status: "success",
        request_id: `req_${body.id_number}`,
      }),
    );
    return;
  }
  if (req.url === "/api/v1/aadhaar-v2/submit-otp") {
    res.end(
      JSON.stringify({
        status_code: 200,
        status: "success",
        data: { full_name: "JOHN DOE", keyEcho: Boolean(body.key) },
      }),
    );
    return;
  }
  res.end(JSON.stringify({ status_code: 404 }));
});
await new Promise((resolve) =>
  mockQuickEkycServer.listen(0, "127.0.0.1", resolve),
);
const proxyServer = createOtpHttpServer({
  quickEkycOrigin: `http://127.0.0.1:${mockQuickEkycServer.address().port}`,
});
await new Promise((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
const proxyBase = `http://127.0.0.1:${proxyServer.address().port}`;
const qGen = await fetch(`${proxyBase}/api/quickekyc/api/v1/aadhaar-v2/generate-otp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ key: "k1", id_number: "123456789012" }),
}).then((r) => r.json());
assert.equal(qGen.request_id, "req_123456789012");
const qSub = await fetch(`${proxyBase}/api/quickekyc/api/v1/aadhaar-v2/submit-otp`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ key: "k1", request_id: qGen.request_id, otp: "123456" }),
}).then((r) => r.json());
assert.equal(qSub.data.full_name, "JOHN DOE");

proxyServer.close();
mockQuickEkycServer.close();
configuredServer.close();
mockDoveServer.close();
console.log("Standalone Dove SMS OTP + QuickEKYC proxy server tests passed");
