import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import {
  buildMaskedSummary,
  isValidIntegrationProvider,
  mergeVaultFields,
  pickConfiguredValue,
  type IntegrationMode,
  type IntegrationProvider,
} from "./integrationsVaultUtils.js";

const ALLOWED_FIELDS: Record<IntegrationProvider, string[]> = {
  aadhaar_kyc: ["clientId", "clientSecret"],
  whatsapp: ["accessToken", "phoneNumberId", "verifyToken", "appSecret"],
  razorpay: ["keyId", "keySecret", "webhookSecret"],
};

export async function readVaultDoc(
  db: Firestore,
  provider: IntegrationProvider,
): Promise<Record<string, unknown>> {
  try {
    const snap = await db.collection("privateIntegrations").doc(provider).get();
    return snap.exists ? ((snap.data() as Record<string, unknown>) ?? {}) : {};
  } catch {
    return {};
  }
}

export async function resolveAadhaarConfig(db: Firestore): Promise<{
  mode: IntegrationMode;
  clientId: string;
  clientSecret: string;
}> {
  const vault = await readVaultDoc(db, "aadhaar_kyc");
  const mode: IntegrationMode =
    vault.mode === "sandbox" ||
    (!vault.mode &&
      (process.env.FUNCTIONS_EMULATOR === "true" ||
        process.env.KYC_PROVIDER === "sandbox"))
      ? "sandbox"
      : "live";
  return {
    mode,
    clientId: pickConfiguredValue(vault.clientId, process.env.CASHFREE_CLIENT_ID),
    clientSecret: pickConfiguredValue(
      vault.clientSecret,
      process.env.CASHFREE_CLIENT_SECRET,
    ),
  };
}

export async function resolveWhatsAppConfig(db: Firestore): Promise<{
  mode: IntegrationMode;
  accessToken: string;
  phoneNumberId: string;
  verifyToken: string;
  appSecret: string;
}> {
  const vault = await readVaultDoc(db, "whatsapp");
  const mode: IntegrationMode =
    vault.mode === "sandbox" ||
    (!vault.mode &&
      (process.env.FUNCTIONS_EMULATOR === "true" ||
        process.env.WHATSAPP_MODE === "sandbox"))
      ? "sandbox"
      : "live";
  return {
    mode,
    accessToken: pickConfiguredValue(
      vault.accessToken,
      process.env.WHATSAPP_ACCESS_TOKEN,
    ),
    phoneNumberId: pickConfiguredValue(
      vault.phoneNumberId,
      process.env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    verifyToken: pickConfiguredValue(
      vault.verifyToken,
      process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    ),
    appSecret: pickConfiguredValue(
      vault.appSecret,
      process.env.WHATSAPP_APP_SECRET,
    ),
  };
}

export async function resolveRazorpayConfig(db: Firestore): Promise<{
  mode: IntegrationMode;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}> {
  const vault = await readVaultDoc(db, "razorpay");
  const mode: IntegrationMode =
    vault.mode === "sandbox" ||
    (!vault.mode &&
      (process.env.FUNCTIONS_EMULATOR === "true" ||
        process.env.PAYMENT_MODE === "sandbox"))
      ? "sandbox"
      : "live";
  return {
    mode,
    keyId: pickConfiguredValue(vault.keyId, process.env.RAZORPAY_KEY_ID),
    keySecret: pickConfiguredValue(
      vault.keySecret,
      process.env.RAZORPAY_KEY_SECRET,
    ),
    webhookSecret: pickConfiguredValue(
      vault.webhookSecret,
      process.env.RAZORPAY_WEBHOOK_SECRET,
    ),
  };
}

/**
 * Super-admin authenticated endpoint to save or clear third-party API credentials
 * inside write-only `privateIntegrations/*` Firestore docs while exposing only
 * masked non-secret status in `settings/integrations`.
 */
export const saveApiIntegration = onRequest(async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const authHeader = String(req.headers.authorization ?? "");
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing staff authorization token" });
    return;
  }

  const db = getFirestore();
  let callerUid: string;
  try {
    const decoded = await getAuth().verifyIdToken(authHeader.slice(7));
    callerUid = decoded.uid;
    const callerDoc = await db.collection("admins").doc(callerUid).get();
    const callerData = callerDoc.data() as
      | { active?: boolean; role?: string }
      | undefined;
    if (
      callerData?.active !== true ||
      (callerData.role && callerData.role !== "super_admin")
    ) {
      res.status(403).json({ error: "Super admin access required" });
      return;
    }
  } catch {
    res.status(401).json({ error: "Invalid authorization token" });
    return;
  }

  const providerRaw = String(req.body?.provider ?? "").trim();
  if (!isValidIntegrationProvider(providerRaw)) {
    res.status(400).json({ error: "Unknown integration provider" });
    return;
  }
  const provider: IntegrationProvider = providerRaw;
  const clear = req.body?.clear === true;
  const mode: IntegrationMode =
    req.body?.mode === "sandbox" ? "sandbox" : "live";

  const vaultRef = db.collection("privateIntegrations").doc(provider);
  const existingSnap = await vaultRef.get();
  const existing = existingSnap.exists
    ? ((existingSnap.data() as Record<string, unknown>) ?? {})
    : {};

  const nextFields = clear
    ? {}
    : mergeVaultFields(
        existing,
        (req.body?.fields as Record<string, unknown>) ?? {},
        ALLOWED_FIELDS[provider],
      );

  await vaultRef.set({
    mode,
    ...nextFields,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: callerUid,
  });

  const summary = buildMaskedSummary(provider, mode, nextFields);
  await db
    .collection("settings")
    .doc("integrations")
    .set(
      {
        [provider]: summary,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

  res.status(200).json({ ok: true, provider, summary });
});
