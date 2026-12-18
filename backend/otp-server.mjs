import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createFirebaseTokenMinter,
  createMemoryOtpStore,
  generateEphemeralSecret,
  hasRealDoveKey,
  loadDotEnvFile,
  processSendCustomerOtp,
  processVerifyCustomerOtp,
  readDoveConfigFromEnv,
  resolveBackendPaths,
} from "../functions/lib/auth/otpService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 32 * 1024;

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function normalizeEndpointPath(rawUrl) {
  const pathname = new URL(rawUrl || "/", "http://127.0.0.1").pathname;
  if (pathname.startsWith("/api/quickekyc/")) {
    return pathname.replace(/^\/api\/quickekyc/, "");
  }
  const parts = pathname.split("/").filter(Boolean);
  return parts.length ? `/${parts[parts.length - 1]}` : "/";
}

export function createOtpHttpServer(options = {}) {
  const quickEkycOrigin = (
    options.quickEkycOrigin || "https://api.quickekyc.com"
  ).replace(/\/$/, "");
  const store = options.store ?? createMemoryOtpStore();
  const doveConfig = options.doveConfig ?? readDoveConfigFromEnv();
  const minter =
    options.minter ?? createFirebaseTokenMinter(resolveBackendPaths(__dirname));
  const hmacSecret =
    options.hmacSecret ??
    (process.env.OTP_HMAC_SECRET &&
    !process.env.OTP_HMAC_SECRET.startsWith("REPLACE_WITH")
      ? process.env.OTP_HMAC_SECRET
      : generateEphemeralSecret());
  const allowPreviewLog =
    options.allowPreviewLog ??
    (Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
      process.env.OTP_LOCAL_PREVIEW === "true");

  return http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        sendJson(res, 204, {});
        return;
      }

      const endpoint = normalizeEndpointPath(req.url);
      if (req.method === "GET" && endpoint === "/health") {
        sendJson(res, 200, {
          status: "ok",
          mode: "dove-sms-standalone",
          otpStorage: "memory",
          smsConfigured: hasRealDoveKey(doveConfig),
          firebaseTokenReady: minter.ready,
          firebaseTokenMode: minter.mode,
        });
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err.message });
        return;
      }

      if (endpoint === "/sendCustomerOtp") {
        const outcome = await processSendCustomerOtp({
          rawPhone: String(body?.phone ?? ""),
          store,
          doveConfig,
          hmacSecret,
          allowPreviewLog,
        });
        sendJson(res, outcome.status, outcome.body);
        return;
      }

      if (endpoint === "/verifyCustomerOtp") {
        const outcome = await processVerifyCustomerOtp({
          rawPhone: String(body?.phone ?? ""),
          rawOtp: String(body?.otp ?? ""),
          store,
          hmacSecret,
          mintCustomToken: (phone) => minter.mint(phone),
        });
        sendJson(res, outcome.status, outcome.body);
        return;
      }

      if (
        endpoint === "/api/v1/aadhaar-v2/generate-otp" ||
        endpoint === "/generate-otp" ||
        endpoint === "/api/v1/aadhaar-v2/submit-otp" ||
        endpoint === "/submit-otp"
      ) {
        const targetPath =
          endpoint.endsWith("generate-otp")
            ? "/api/v1/aadhaar-v2/generate-otp"
            : "/api/v1/aadhaar-v2/submit-otp";
        try {
          const upstream = await fetch(`${quickEkycOrigin}${targetPath}`, {
            method: "POST",
            signal: AbortSignal.timeout(15000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body ?? {}),
          });
          const data = await upstream.json().catch(() => ({}));
          sendJson(res, upstream.status, data);
        } catch (err) {
          sendJson(res, 502, {
            error:
              err instanceof Error ? err.message : "QuickEKYC upstream failed",
          });
        }
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : "Internal server error",
      });
    }
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  loadDotEnvFile(path.join(__dirname, ".env"));
  loadDotEnvFile(path.resolve(__dirname, "..", "functions", ".env"));

  const port = Number(process.env.PORT || "5050");
  const doveConfig = readDoveConfigFromEnv();
  const minter = createFirebaseTokenMinter(resolveBackendPaths(__dirname));
  const server = createOtpHttpServer({ doveConfig, minter });

  server.listen(port, "0.0.0.0", () => {
    console.log(`Dove SMS OTP server listening on http://0.0.0.0:${port}`);
    console.log(`  OTP storage: memory (no Firestore required)`);
    console.log(
      `  Dove SMS: ${hasRealDoveKey(doveConfig) ? `configured (${doveConfig.username} / ${doveConfig.senderId})` : "DOVE_SMS_KEY missing"}`,
    );
    console.log(
      `  Firebase custom token: ${minter.ready ? `ready (${minter.mode})` : "not configured (add backend/serviceAccountKey.json or FIREBASE_AUTH_EMULATOR_HOST)"}`,
    );
  });
}
