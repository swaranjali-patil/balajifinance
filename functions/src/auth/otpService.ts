import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import {
  buildDoveSmsUrl,
  generateSixDigitOtp,
  hashOtp,
  normalizeIndianPhone,
  timingSafeHashEquals,
  validateOtpFormat,
  type DoveSmsConfig,
} from "./otpUtils.js";

export const OTP_TTL_MS = 5 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_VERIFY_ATTEMPTS = 5;

export interface OtpChallengeRecord {
  otpHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

export type VerifyTransactionOutcome =
  | { ok: true }
  | { ok: false; status: number; error: string };

export interface OtpChallengeStore {
  getLastSentAt(normalizedPhone: string): Promise<number>;
  saveChallenge(
    normalizedPhone: string,
    record: OtpChallengeRecord,
  ): Promise<void>;
  verifyAndConsume(
    normalizedPhone: string,
    evaluator: (
      existing: OtpChallengeRecord | null,
      now: number,
    ) => {
      outcome: VerifyTransactionOutcome;
      nextRecord?: OtpChallengeRecord | null;
    },
  ): Promise<VerifyTransactionOutcome>;
}

/**
 * In-memory OTP challenge store for standalone Node / Spark-plan execution
 * (does not read or write Cloud Firestore).
 */
export function createMemoryOtpStore(): OtpChallengeStore {
  const challenges = new Map<string, OtpChallengeRecord>();

  return {
    async getLastSentAt(normalizedPhone) {
      return challenges.get(normalizedPhone)?.lastSentAt ?? 0;
    },
    async saveChallenge(normalizedPhone, record) {
      challenges.set(normalizedPhone, record);
    },
    async verifyAndConsume(normalizedPhone, evaluator) {
      const now = Date.now();
      const existing = challenges.get(normalizedPhone) ?? null;
      const decision = evaluator(existing, now);
      if (decision.nextRecord === null) {
        challenges.delete(normalizedPhone);
      } else if (decision.nextRecord) {
        challenges.set(normalizedPhone, decision.nextRecord);
      }
      return decision.outcome;
    },
  };
}

export function readDoveConfigFromEnv(): DoveSmsConfig {
  return {
    baseUrl:
      process.env.DOVE_SMS_URL ?? "https://mobicomm.dove-sms.com/submitsms.jsp",
    username: process.env.DOVE_SMS_USER ?? "Experts",
    authKey: process.env.DOVE_SMS_KEY ?? "",
    senderId: process.env.DOVE_SMS_SENDER_ID ?? "EXTSKL",
    accUsage: process.env.DOVE_SMS_ACCUSAGE ?? "1",
    template:
      process.env.DOVE_SMS_TEMPLATE ??
      "Your Verification Code for login is {OTP}. - Expertskill Technology.",
  };
}

export function hasRealDoveKey(config: DoveSmsConfig): boolean {
  return (
    Boolean(config.username) &&
    Boolean(config.authKey) &&
    !config.authKey.startsWith("REPLACE_WITH")
  );
}

export function readOtpHmacSecret(allowDevFallback = false): string {
  const configured = process.env.OTP_HMAC_SECRET;
  if (configured && !configured.startsWith("REPLACE_WITH")) {
    return configured;
  }
  if (allowDevFallback || process.env.FUNCTIONS_EMULATOR === "true") {
    return "local-emulator-otp-secret";
  }
  throw new Error("OTP_HMAC_SECRET is not configured");
}

export interface FirebaseTokenMinter {
  ready: boolean;
  mode: "emulator" | "service_account" | "unconfigured";
  mint(normalizedPhone: string): Promise<{ uid: string; customToken: string }>;
}

/**
 * Resolves a Firebase Admin Auth custom-token issuer using either the local Auth
 * Emulator (`FIREBASE_AUTH_EMULATOR_HOST`) or a Service Account JSON on disk.
 */
export function createFirebaseTokenMinter(
  serviceAccountPaths: string[] = [],
): FirebaseTokenMinter {
  const projectId =
    process.env.GCLOUD_PROJECT ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    "balaji-finance-fbf9a";

  let mode: FirebaseTokenMinter["mode"] = "unconfigured";
  let authClient: Auth | null = null;

  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    mode = "emulator";
    if (getApps().length === 0) {
      initializeApp({ projectId });
    }
    authClient = getAuth();
  } else {
    const candidates = [
      process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "",
      ...serviceAccountPaths,
    ].filter(Boolean);
    const matched = candidates.find((p) => fs.existsSync(p));
    if (matched) {
      mode = "service_account";
      const parsed = JSON.parse(fs.readFileSync(matched, "utf8"));
      if (getApps().length === 0) {
        initializeApp({
          credential: cert(parsed),
          projectId: parsed.project_id ?? projectId,
        });
      }
      authClient = getAuth();
    }
  }

  return {
    ready: Boolean(authClient),
    mode,
    async mint(normalizedPhone) {
      if (!authClient) {
        throw new Error(
          "Firebase Service Account JSON is missing (cannot sign live Firestore login token)",
        );
      }
      return mintCustomerCustomTokenForPhone(authClient, normalizedPhone);
    },
  };
}

export async function mintCustomerCustomTokenForPhone(
  adminAuth: Auth,
  normalizedPhone: string,
): Promise<{ uid: string; customToken: string }> {
  let uid: string;
  try {
    const existingUser = await adminAuth.getUserByPhoneNumber(normalizedPhone);
    uid = existingUser.uid;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== "auth/user-not-found") {
      throw err;
    }
    const created = await adminAuth.createUser({
      phoneNumber: normalizedPhone,
    });
    uid = created.uid;
  }

  const customToken = await adminAuth.createCustomToken(uid, {
    phone_number: normalizedPhone,
    role: "customer",
  });
  return { uid, customToken };
}

export interface HttpOutcome {
  status: number;
  body: Record<string, unknown>;
}

export async function processSendCustomerOtp(params: {
  rawPhone: string;
  store: OtpChallengeStore;
  doveConfig: DoveSmsConfig;
  hmacSecret: string;
  allowPreviewLog: boolean;
}): Promise<HttpOutcome> {
  let normalizedPhone: string;
  try {
    normalizedPhone = normalizeIndianPhone(params.rawPhone);
  } catch (err) {
    return { status: 400, body: { error: (err as Error).message } };
  }

  const now = Date.now();
  const lastSentAt = await params.store.getLastSentAt(normalizedPhone);
  const remainingMs = RESEND_COOLDOWN_MS - (now - lastSentAt);
  if (lastSentAt > 0 && remainingMs > 0) {
    return {
      status: 429,
      body: {
        error: "Please wait before requesting another OTP",
        retryAfterSeconds: Math.ceil(remainingMs / 1000),
      },
    };
  }

  const otp = generateSixDigitOtp();
  const otpHash = hashOtp(normalizedPhone, otp, params.hmacSecret);
  const record: OtpChallengeRecord = {
    otpHash,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  };

  if (!hasRealDoveKey(params.doveConfig)) {
    if (params.allowPreviewLog) {
      await params.store.saveChallenge(normalizedPhone, record);
      console.info(`[EMULATOR OTP] ${normalizedPhone} -> ${otp}`);
      return {
        status: 200,
        body: { ok: true, emulator: true, cooldownSeconds: 60 },
      };
    }
    return {
      status: 503,
      body: { error: "SMS gateway credentials (DOVE_SMS_KEY) not configured" },
    };
  }

  const smsUrl = buildDoveSmsUrl(params.doveConfig, normalizedPhone, otp);
  try {
    const smsRes = await fetch(smsUrl, { method: "GET" });
    const smsBody = await smsRes.text();
    if (!smsRes.ok || !/success/i.test(smsBody)) {
      console.error("Dove SMS rejected request:", smsRes.status, smsBody);
      return { status: 502, body: { error: "Failed to dispatch SMS OTP" } };
    }
  } catch (err) {
    console.error("Dove SMS network error:", err);
    return { status: 502, body: { error: "SMS gateway unreachable" } };
  }

  await params.store.saveChallenge(normalizedPhone, record);
  return { status: 200, body: { ok: true, cooldownSeconds: 60 } };
}

export async function processVerifyCustomerOtp(params: {
  rawPhone: string;
  rawOtp: string;
  store: OtpChallengeStore;
  hmacSecret: string;
  mintCustomToken: (
    normalizedPhone: string,
  ) => Promise<{ uid: string; customToken: string }>;
}): Promise<HttpOutcome> {
  let normalizedPhone: string;
  let otp: string;
  try {
    normalizedPhone = normalizeIndianPhone(params.rawPhone);
    otp = validateOtpFormat(params.rawOtp);
  } catch (err) {
    return { status: 400, body: { error: (err as Error).message } };
  }

  const verificationResult = await params.store.verifyAndConsume(
    normalizedPhone,
    (existing, now) => {
      if (!existing) {
        return {
          outcome: { ok: false, status: 400, error: "Request an OTP first" },
        };
      }
      if (now > existing.expiresAt) {
        return {
          outcome: {
            ok: false,
            status: 400,
            error: "OTP expired. Please resend.",
          },
          nextRecord: null,
        };
      }
      if (existing.attempts >= MAX_VERIFY_ATTEMPTS) {
        return {
          outcome: {
            ok: false,
            status: 429,
            error: "Too many wrong attempts. Request a new OTP.",
          },
        };
      }
      const expectedHash = hashOtp(normalizedPhone, otp, params.hmacSecret);
      if (!timingSafeHashEquals(expectedHash, existing.otpHash)) {
        return {
          outcome: { ok: false, status: 401, error: "Invalid OTP" },
          nextRecord: { ...existing, attempts: existing.attempts + 1 },
        };
      }
      return { outcome: { ok: true }, nextRecord: null };
    },
  );

  if (!verificationResult.ok) {
    return {
      status: verificationResult.status,
      body: { error: verificationResult.error },
    };
  }

  try {
    const issued = await params.mintCustomToken(normalizedPhone);
    return {
      status: 200,
      body: {
        customToken: issued.customToken,
        uid: issued.uid,
        phone: normalizedPhone,
      },
    };
  } catch (err) {
    const msg = (err as Error).message;
    console.error("Token minting failed:", err);
    if (msg.includes("Service Account")) {
      return {
        status: 503,
        body: {
          error:
            "OTP verified, but backend needs backend/serviceAccountKey.json to sign live Firestore login.",
        },
      };
    }
    return { status: 500, body: { error: "Unable to resolve user account" } };
  }
}

export function generateEphemeralSecret(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function loadDotEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export function resolveBackendPaths(backendDir: string): string[] {
  return [
    path.join(backendDir, "serviceAccountKey.json"),
    path.join(backendDir, "service-account.json"),
  ];
}
