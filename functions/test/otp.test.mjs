import assert from "node:assert/strict";
import {
  buildDoveSmsUrl,
  generateSixDigitOtp,
  hashOtp,
  normalizeIndianPhone,
  timingSafeHashEquals,
  validateOtpFormat,
} from "../lib/auth/otpUtils.js";

assert.equal(normalizeIndianPhone("9876543210"), "+919876543210");
assert.equal(normalizeIndianPhone("+919876543210"), "+919876543210");
assert.throws(() => normalizeIndianPhone("12345"));

assert.equal(validateOtpFormat(" 123456 "), "123456");
assert.throws(() => validateOtpFormat("12ab56"));

const otp = generateSixDigitOtp();
assert.match(otp, /^\d{6}$/);

const h1 = hashOtp("+919876543210", "123456", "test-secret");
const h2 = hashOtp("+919876543210", "123456", "test-secret");
const h3 = hashOtp("+919876543210", "654321", "test-secret");
assert.equal(timingSafeHashEquals(h1, h2), true);
assert.equal(timingSafeHashEquals(h1, h3), false);

const smsUrl = buildDoveSmsUrl(
  {
    baseUrl: "https://mobicomm.dove-sms.com/submitsms.jsp",
    username: "Experts",
    authKey: "TEST_KEY",
    senderId: "EXTSKL",
    accUsage: "1",
    template: "Your Verification Code for login is {OTP}. - Expertskill Technology.",
  },
  "+919876543210",
  "482910",
);

const parsed = new URL(smsUrl);
assert.equal(parsed.origin + parsed.pathname, "https://mobicomm.dove-sms.com/submitsms.jsp");
assert.equal(parsed.searchParams.get("user"), "Experts");
assert.equal(parsed.searchParams.get("key"), "TEST_KEY");
assert.equal(parsed.searchParams.get("mobile"), "+919876543210");
assert.equal(parsed.searchParams.get("senderid"), "EXTSKL");
assert.match(parsed.searchParams.get("message") ?? "", /482910/);

console.log("OTP utility tests passed");
