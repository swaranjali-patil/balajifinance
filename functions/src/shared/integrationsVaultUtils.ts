export type IntegrationProvider = "aadhaar_kyc" | "whatsapp" | "razorpay";

export type IntegrationMode = "live" | "sandbox";

export interface MaskedProviderSummary {
  configured: boolean;
  mode: IntegrationMode;
  primaryPreview: string;
  secretPreview: string;
  webhookConfigured: boolean;
  updatedAtIso: string;
}

const VALID_PROVIDERS = new Set<string>([
  "aadhaar_kyc",
  "whatsapp",
  "razorpay",
]);

export function isValidIntegrationProvider(
  value: string,
): value is IntegrationProvider {
  return VALID_PROVIDERS.has(value);
}

export function pickConfiguredValue(
  vaultValue: unknown,
  envValue?: string,
): string {
  const fromVault = typeof vaultValue === "string" ? vaultValue.trim() : "";
  if (fromVault && !fromVault.startsWith("REPLACE_WITH")) {
    return fromVault;
  }
  const fromEnv = typeof envValue === "string" ? envValue.trim() : "";
  if (fromEnv && !fromEnv.startsWith("REPLACE_WITH")) {
    return fromEnv;
  }
  return "";
}

export function maskSecretTail(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

export function mergeVaultFields(
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>,
  allowedKeys: string[],
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const key of allowedKeys) {
    const nextVal = typeof incoming[key] === "string" ? incoming[key].trim() : "";
    if (nextVal) {
      merged[key] = nextVal;
    } else if (typeof existing[key] === "string" && existing[key]) {
      merged[key] = String(existing[key]);
    }
  }
  return merged;
}

export function buildMaskedSummary(
  provider: IntegrationProvider,
  mode: IntegrationMode,
  fields: Record<string, string>,
  nowIso = new Date().toISOString(),
): MaskedProviderSummary {
  if (provider === "aadhaar_kyc") {
    const primary = fields.clientId ?? "";
    const secret = fields.clientSecret ?? "";
    return {
      configured: Boolean(primary && secret),
      mode,
      primaryPreview: maskSecretTail(primary),
      secretPreview: maskSecretTail(secret),
      webhookConfigured: false,
      updatedAtIso: nowIso,
    };
  }
  if (provider === "whatsapp") {
    const primary = fields.phoneNumberId ?? "";
    const secret = fields.accessToken ?? "";
    const webhookConfigured = Boolean(
      fields.verifyToken && fields.appSecret,
    );
    return {
      configured: Boolean(primary && secret),
      mode,
      primaryPreview: maskSecretTail(primary),
      secretPreview: maskSecretTail(secret),
      webhookConfigured,
      updatedAtIso: nowIso,
    };
  }
  const primary = fields.keyId ?? "";
  const secret = fields.keySecret ?? "";
  return {
    configured: Boolean(primary && secret),
    mode,
    primaryPreview: maskSecretTail(primary),
    secretPreview: maskSecretTail(secret),
    webhookConfigured: Boolean(fields.webhookSecret),
    updatedAtIso: nowIso,
  };
}
