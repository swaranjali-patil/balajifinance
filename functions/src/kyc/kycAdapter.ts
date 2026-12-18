import crypto from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { resolveAadhaarConfig } from "../shared/integrationsVault.js";
import { findMatchingRedZones } from "../shared/schedule.js";
import {
  buildSandboxAadhaarProfile,
  validateAadhaar12,
  type AadhaarAutoFillProfile,
} from "./kycUtils.js";

function applyCors(res: { set: (k: string, v: string) => void }): void {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

async function authenticateBearerUid(
  authHeader: string | undefined,
): Promise<string> {
  if (!authHeader?.startsWith("Bearer ")) {
    throw new Error("Missing Bearer token");
  }
  const decoded = await getAuth().verifyIdToken(authHeader.slice(7));
  return decoded.uid;
}

function isSandboxKyc(): boolean {
  return (
    process.env.FUNCTIONS_EMULATOR === "true" ||
    process.env.KYC_PROVIDER === "sandbox"
  );
}

function hasLiveCashfreeKeys(): boolean {
  const id = process.env.CASHFREE_CLIENT_ID;
  const secret = process.env.CASHFREE_CLIENT_SECRET;
  return Boolean(
    id &&
      secret &&
      !id.startsWith("REPLACE_WITH") &&
      !secret.startsWith("REPLACE_WITH"),
  );
}

export const requestAadhaarOtp = onRequest(async (req, res) => {
  applyCors(res);
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let uid: string;
  try {
    uid = await authenticateBearerUid(req.headers.authorization);
  } catch {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  let aadhaar12: string;
  let masked: string;
  try {
    const parsed = validateAadhaar12(String(req.body?.aadhaarNumber ?? ""));
    aadhaar12 = parsed.aadhaar12;
    masked = parsed.masked;
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  const db = getFirestore();
  const cfg = await resolveAadhaarConfig(db);
  const forWalkInRequested = req.body?.forWalkIn === true;
  if (forWalkInRequested) {
    const staffSnap = await db.collection("admins").doc(uid).get();
    if (staffSnap.data()?.active !== true) {
      res.status(403).json({ error: "Staff access required for walk-in KYC" });
      return;
    }
  }

  let refId: string;
  let sandbox = false;

  if (cfg.mode === "sandbox") {
    sandbox = true;
    refId = `sbx_okyc_${crypto.randomBytes(8).toString("hex")}`;
  } else {
    if (!cfg.clientId || !cfg.clientSecret) {
      res.status(503).json({
        error:
          "Live Aadhaar KYC API keys are not configured. Save keys in Settings -> API Integrations.",
      });
      return;
    }
    const cfRes = await fetch(
      "https://api.cashfree.com/verification/offline-aadhaar/otp",
      {
        method: "POST",
        headers: {
          "x-client-id": cfg.clientId,
          "x-client-secret": cfg.clientSecret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ aadhaar_number: aadhaar12 }),
      },
    );
    const cfJson = (await cfRes.json()) as {
      ref_id?: string;
      message?: string;
    };
    if (!cfRes.ok || !cfJson.ref_id) {
      res
        .status(502)
        .json({ error: cfJson.message ?? "Aadhaar OTP request failed" });
      return;
    }
    refId = String(cfJson.ref_id);
  }

  await db.collection("kycSessions").doc(refId).set({
    uid,
    aadhaarMasked: masked,
    sandbox,
    forWalkIn: forWalkInRequested,
    failedAttempts: 0,
    expiresAt: Date.now() + 10 * 60 * 1000,
    createdAt: FieldValue.serverTimestamp(),
    ...(sandbox ? { aadhaarLast4: aadhaar12.slice(-4) } : {}),
  });

  res.status(200).json({
    refId,
    aadhaarMasked: masked,
    sandbox,
    message: sandbox
      ? "Sandbox Aadhaar OTP generated (enter 123456 to auto-fill)"
      : "OTP sent to Aadhaar-linked mobile number",
  });
});

export const verifyAadhaarOtp = onRequest(async (req, res) => {
  applyCors(res);
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let uid: string;
  try {
    uid = await authenticateBearerUid(req.headers.authorization);
  } catch {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const refId = String(req.body?.refId ?? "").trim();
  const otp = String(req.body?.otp ?? "").trim();
  if (!refId || !/^\d{6}$/.test(otp)) {
    res.status(400).json({ error: "Valid refId and 6-digit OTP required" });
    return;
  }

  const db = getFirestore();
  const sessionRef = db.collection("kycSessions").doc(refId);
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    res.status(404).json({ error: "KYC session expired or not found" });
    return;
  }

  const session = sessionSnap.data() as {
    uid: string;
    aadhaarMasked: string;
    sandbox: boolean;
    forWalkIn?: boolean;
    failedAttempts?: number;
    expiresAt: number;
    aadhaarLast4?: string;
  };
  if (session.uid !== uid) {
    res.status(403).json({ error: "Session belongs to another user" });
    return;
  }
  if (Date.now() > session.expiresAt) {
    await sessionRef.delete();
    res.status(400).json({ error: "Aadhaar OTP session expired" });
    return;
  }
  if ((session.failedAttempts ?? 0) >= 5) {
    await sessionRef.delete();
    res.status(429).json({ error: "Too many failed OTP attempts" });
    return;
  }

  const cfg = await resolveAadhaarConfig(db);
  let profile: AadhaarAutoFillProfile;
  if (session.sandbox) {
    if (cfg.mode !== "sandbox" && !isSandboxKyc()) {
      res
        .status(503)
        .json({ error: "Sandbox KYC verification is disabled in live mode" });
      return;
    }
    if (otp !== "123456") {
      await sessionRef.update({ failedAttempts: FieldValue.increment(1) });
      res.status(401).json({ error: "Invalid Sandbox OTP (use 123456)" });
      return;
    }
    profile = buildSandboxAadhaarProfile(
      `00000000${session.aadhaarLast4 ?? "1234"}`,
    );
  } else {
    if (!cfg.clientId || !cfg.clientSecret) {
      res.status(503).json({
        error:
          "Live Aadhaar KYC API keys are not configured. Save keys in Settings -> API Integrations.",
      });
      return;
    }
    const cfRes = await fetch(
      "https://api.cashfree.com/verification/offline-aadhaar/verify",
      {
        method: "POST",
        headers: {
          "x-client-id": cfg.clientId,
          "x-client-secret": cfg.clientSecret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ otp, ref_id: refId }),
      },
    );
    const cfJson = (await cfRes.json()) as {
      name?: string;
      address?: string;
      split_address?: { vtc?: string; dist?: string };
      gender?: string;
      dob?: string;
      message?: string;
    };
    if (!cfRes.ok || !cfJson.name) {
      res
        .status(400)
        .json({ error: cfJson.message ?? "Aadhaar verification failed" });
      return;
    }
    profile = {
      name: cfJson.name,
      address: cfJson.address ?? "",
      village: cfJson.split_address?.vtc ?? cfJson.split_address?.dist ?? "",
      gender: cfJson.gender ?? "",
      dob: cfJson.dob ?? "",
      aadhaarMasked: session.aadhaarMasked,
    };
  }

  const riskZoneSnap = await db.collection("settings").doc("riskZones").get();
  const restrictedAreas = Array.isArray(riskZoneSnap.data()?.areas)
    ? (riskZoneSnap.data()!.areas as string[])
    : [];
  const matchedZones = findMatchingRedZones(
    `${profile.address} ${profile.village}`,
    restrictedAreas,
  );

  await sessionRef.delete();

  if (!session.forWalkIn) {
    await db.collection("customers").doc(uid).set(
      {
        name: profile.name,
        address: profile.address,
        village: profile.village,
        aadhaarMasked: profile.aadhaarMasked,
        redZoneFlagged: matchedZones.length > 0,
        kycStatus: "submitted",
        updated: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  res.status(200).json({
    ok: true,
    profile,
    redZoneMatched: matchedZones,
    forWalkIn: Boolean(session.forWalkIn),
  });
});
