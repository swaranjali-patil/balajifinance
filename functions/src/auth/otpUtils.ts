import crypto from "node:crypto";

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const SIX_DIGIT_OTP_RE = /^\d{6}$/;

export function normalizeIndianPhone(rawPhone: string): string {
  const cleaned = rawPhone.trim().replace(/^\+91/, "");
  if (!INDIAN_MOBILE_RE.test(cleaned)) {
    throw new Error("Enter a valid 10-digit Indian mobile number");
  }
  return `+91${cleaned}`;
}

export function validateOtpFormat(rawOtp: string): string {
  const cleaned = rawOtp.trim();
  if (!SIX_DIGIT_OTP_RE.test(cleaned)) {
    throw new Error("Enter a valid 6-digit OTP");
  }
  return cleaned;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(phone: string, otp: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${phone}:${otp}`)
    .digest("hex");
}

export function timingSafeHashEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface DoveSmsConfig {
  baseUrl: string;
  username: string;
  authKey: string;
  senderId: string;
  accUsage: string;
  template: string;
}

export function buildDoveSmsUrl(
  config: DoveSmsConfig,
  normalizedPhone: string,
  otp: string,
): string {
  const message = config.template.replace("{OTP}", otp);
  const params = new URLSearchParams({
    user: config.username,
    key: config.authKey,
    mobile: normalizedPhone,
    message,
    accusage: config.accUsage,
    senderid: config.senderId,
  });
  return `${config.baseUrl}?${params.toString()}`;
}
