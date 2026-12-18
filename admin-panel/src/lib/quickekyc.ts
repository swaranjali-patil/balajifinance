import { findMatchingRedZones } from "./schedule.ts";
import type {
  AadhaarAutoFillResult,
  IntegrationMode,
  IntegrationProvider,
  MaskedProviderSummary,
} from "../types/domain.ts";

export function validateAadhaar12(raw: string): {
  aadhaar12: string;
  masked: string;
} {
  const digits = raw.replace(/\D/g, "");
  if (!/^\d{12}$/.test(digits)) {
    throw new Error("Enter a valid 12-digit Aadhaar number");
  }
  return {
    aadhaar12: digits,
    masked: `XXXX-XXXX-${digits.slice(-4)}`,
  };
}

export function maskSecretTail(value: string): string {
  const clean = value.trim();
  if (!clean) return "";
  if (clean.length <= 4) return "••••";
  return `••••${clean.slice(-4)}`;
}

export function mergeVaultFields(
  existing: Record<string, unknown>,
  incoming: Record<string, string>,
  allowedFields: readonly string[],
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const field of allowedFields) {
    const prevVal = existing[field];
    if (typeof prevVal === "string" && prevVal.trim()) {
      merged[field] = prevVal.trim();
    }
    const nextVal = incoming[field];
    if (typeof nextVal === "string" && nextVal.trim()) {
      merged[field] = nextVal.trim();
    }
  }
  return merged;
}

export function buildVaultSummary(
  provider: IntegrationProvider,
  mode: IntegrationMode,
  fields: Record<string, string>,
  updatedAtIso: string,
): MaskedProviderSummary {
  const str = (key: string) =>
    typeof fields[key] === "string" ? fields[key].trim() : "";

  if (provider === "aadhaar_kyc") {
    const apiKey = str("apiKey") || str("clientId");
    const legacySecret = str("clientSecret");
    const configured = mode === "sandbox" || Boolean(apiKey);
    return {
      configured,
      mode,
      primaryPreview: maskSecretTail(apiKey),
      secretPreview: maskSecretTail(legacySecret),
      webhookConfigured: false,
      updatedAtIso,
    };
  }

  if (provider === "whatsapp") {
    const phoneNumberId = str("phoneNumberId");
    const accessToken = str("accessToken");
    const verifyToken = str("verifyToken");
    const appSecret = str("appSecret");
    return {
      configured: Boolean(phoneNumberId && accessToken),
      mode,
      primaryPreview: maskSecretTail(phoneNumberId),
      secretPreview: maskSecretTail(accessToken),
      webhookConfigured: Boolean(verifyToken && appSecret),
      updatedAtIso,
    };
  }

  const keyId = str("keyId");
  const keySecret = str("keySecret");
  const webhookSecret = str("webhookSecret");
  return {
    configured: Boolean(keyId && keySecret),
    mode,
    primaryPreview: maskSecretTail(keyId),
    secretPreview: maskSecretTail(keySecret),
    webhookConfigured: Boolean(webhookSecret),
    updatedAtIso,
  };
}

export function buildQuickEkycGeneratePayload(
  apiKey: string,
  aadhaar12: string,
): { key: string; id_number: string } {
  const key = apiKey.trim();
  if (!key) {
    throw new Error(
      "QuickEKYC API Key is missing. Save it in Settings -> API Integrations Vault.",
    );
  }
  return {
    key,
    id_number: validateAadhaar12(aadhaar12).aadhaar12,
  };
}

export function buildQuickEkycSubmitPayload(
  apiKey: string,
  requestId: string,
  otp: string,
): { key: string; request_id: string; otp: string } {
  const key = apiKey.trim();
  const cleanReqId = requestId.trim();
  const cleanOtp = otp.trim();
  if (!key) {
    throw new Error(
      "QuickEKYC API Key is missing. Save it in Settings -> API Integrations Vault.",
    );
  }
  if (!cleanReqId || !/^\d{6}$/.test(cleanOtp)) {
    throw new Error("Enter valid request ID and 6-digit Aadhaar OTP");
  }
  return {
    key,
    request_id: cleanReqId,
    otp: cleanOtp,
  };
}

export function parseQuickEkycGenerateResponse(raw: unknown): {
  requestId: string;
  message: string;
  preLinkedMobile?: string;
} {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const data = (obj.data ?? {}) as Record<string, unknown>;
  const statusCode = Number(obj.status_code ?? obj.statusCode ?? 0);
  const statusText = String(obj.status ?? "").toLowerCase();
  if (data.if_number === false || data.otp_sent === false) {
    throw new Error(
      "No mobile number is registered with this Aadhaar number in UIDAI.",
    );
  }
  const requestId = String(
    obj.request_id ?? obj.requestId ?? data.request_id ?? data.client_id ?? "",
  ).trim();
  const message = String(
    obj.message ??
      obj.error ??
      (requestId ? "OTP sent to Aadhaar-linked mobile number" : ""),
  ).trim();
  const preLinkedMobile = String(
    data.mobile ??
      data.masked_mobile ??
      data.last_digits ??
      obj.last_digits ??
      "",
  ).trim();

  if (
    !requestId ||
    (statusCode !== 0 && statusCode >= 400) ||
    statusText === "error" ||
    statusText === "failed"
  ) {
    throw new Error(message || "QuickEKYC OTP generation failed");
  }

  return {
    requestId,
    message: message || "OTP sent to Aadhaar-linked mobile number",
    ...(preLinkedMobile ? { preLinkedMobile } : {}),
  };
}

function formatAddressObject(addrObj: Record<string, unknown>): {
  fullAddress: string;
  village: string;
} {
  const parts = [
    addrObj.house,
    addrObj.street,
    addrObj.landmark,
    addrObj.loc,
    addrObj.vtc,
    addrObj.po,
    addrObj.subdist,
    addrObj.dist,
    addrObj.state,
    addrObj.country,
    addrObj.zip ?? addrObj.pincode,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);
  const village = String(
    addrObj.vtc ?? addrObj.loc ?? addrObj.dist ?? addrObj.subdist ?? "",
  ).trim();
  return { fullAddress: parts.join(", "), village };
}

function extractVillageFromAddressString(address: string): string {
  const tokens = address
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^\d{6}$/.test(s));
  if (tokens.length >= 3) {
    return tokens[tokens.length - 2] ?? tokens[tokens.length - 1] ?? "";
  }
  if (tokens.length === 2) {
    return tokens[0];
  }
  return tokens[0] ?? "";
}

function normalizeProfileImage(raw: unknown): string | undefined {
  const val = String(raw ?? "").trim();
  if (
    !val ||
    val === "base64_or_image_url_if_available" ||
    val === "null" ||
    val === "undefined"
  ) {
    return undefined;
  }
  if (
    val.startsWith("data:image/") ||
    val.startsWith("https://") ||
    val.startsWith("http://")
  ) {
    return val;
  }
  return `data:image/jpeg;base64,${val}`;
}

export function parseQuickEkycSubmitResponse(
  raw: unknown,
  aadhaarMasked: string,
  riskZones: string[],
): AadhaarAutoFillResult {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const statusCode = Number(obj.status_code ?? obj.statusCode ?? 0);
  const statusText = String(obj.status ?? "").toLowerCase();
  const data = (
    obj.data && typeof obj.data === "object" ? obj.data : obj
  ) as Record<string, unknown>;

  const name = String(
    data.full_name ?? data.name ?? data.fullName ?? "",
  ).trim();
  if (
    !name ||
    (statusCode !== 0 && statusCode >= 400) ||
    statusText === "error" ||
    statusText === "failed"
  ) {
    const errMsg = String(obj.message ?? obj.error ?? "");
    throw new Error(errMsg || "QuickEKYC OTP verification failed");
  }

  let address = "";
  let village = "";
  if (data.address && typeof data.address === "object") {
    const parsed = formatAddressObject(data.address as Record<string, unknown>);
    address = parsed.fullAddress;
    village = parsed.village;
  } else {
    const splitAddr =
      data.split_address && typeof data.split_address === "object"
        ? (data.split_address as Record<string, unknown>)
        : undefined;
    const formattedSplit = splitAddr ? formatAddressObject(splitAddr) : null;
    address =
      String(data.address ?? data.full_address ?? "").trim() ||
      formattedSplit?.fullAddress ||
      "";
    village =
      formattedSplit?.village || extractVillageFromAddressString(address);
  }

  const profileImage = normalizeProfileImage(
    data.profile_image ?? data.photo ?? data.image,
  );
  const aadhaarMobile = String(
    data.mobile ??
      data.masked_mobile ??
      data.masked_mobile_number ??
      data.mobile_number ??
      data.phone ??
      data.last_digits ??
      data.mobile_last_digits ??
      data.last_3_digits ??
      data.last_4_digits ??
      obj.mobile ??
      obj.last_digits ??
      "",
  ).trim();
  const mobileHash = String(
    data.mobile_hash ?? data.mobileHash ?? obj.mobile_hash ?? "",
  )
    .trim()
    .toLowerCase();
  const profile: AadhaarAutoFillResult["profile"] = {
    name,
    address,
    village,
    gender: String(data.gender ?? "").trim(),
    dob: String(data.dob ?? "").trim(),
    aadhaarMasked,
    ...(aadhaarMobile ? { aadhaarMobile } : {}),
    ...(mobileHash ? { mobileHash } : {}),
    ...(profileImage ? { profileImage } : {}),
  };

  const redZoneMatched = findMatchingRedZones(
    `${profile.address} ${profile.village}`,
    riskZones,
  );
  return { profile, redZoneMatched };
}

export function buildSandboxAadhaarResult(
  aadhaar12: string,
  riskZones: string[],
): AadhaarAutoFillResult {
  const { aadhaar12: digits, masked } = validateAadhaar12(aadhaar12);
  const isRiskZoneSample = digits.endsWith("9999");
  const profile: AadhaarAutoFillResult["profile"] = {
    name: isRiskZoneSample ? "Emulator Test Borrower" : "Verified KYC Borrower",
    address: isRiskZoneSample
      ? "Lane 4, Sanjay Nagar, Sangli 416416"
      : "Station Road, Miraj, Sangli 416410",
    village: isRiskZoneSample ? "Sanjay Nagar" : "Miraj",
    gender: "M",
    dob: "1994-06-15",
    aadhaarMasked: masked,
  };
  return {
    profile,
    redZoneMatched: findMatchingRedZones(
      `${profile.address} ${profile.village}`,
      riskZones,
    ),
  };
}

export function extractAadhaarMobileSuffix(maskedOrFull: string): string {
  const match = maskedOrFull.trim().match(/(\d+)$/);
  if (!match) return "";
  const digits = match[1];
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function checkAadhaarMobileMatch(
  enteredPhoneRaw: string,
  aadhaarMobileRaw?: string,
): {
  status: "matched" | "mismatch" | "unavailable";
  expectedSuffix: string;
  maskedDisplay: string;
} {
  const maskedDisplay = (aadhaarMobileRaw ?? "").trim();
  if (!maskedDisplay) {
    return { status: "unavailable", expectedSuffix: "", maskedDisplay: "" };
  }
  const suffix = extractAadhaarMobileSuffix(maskedDisplay);
  if (suffix.length < 2) {
    return { status: "unavailable", expectedSuffix: "", maskedDisplay };
  }
  const cleanTen = enteredPhoneRaw.replace(/\D/g, "").slice(-10);
  if (!/^[6-9]\d{9}$/.test(cleanTen)) {
    return { status: "mismatch", expectedSuffix: suffix, maskedDisplay };
  }
  return cleanTen.endsWith(suffix)
    ? { status: "matched", expectedSuffix: suffix, maskedDisplay }
    : { status: "mismatch", expectedSuffix: suffix, maskedDisplay };
}

export async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return "";
  const buf = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function matchesUnsaltedMobileHash(
  enteredPhoneRaw: string,
  mobileHash?: string,
): Promise<boolean> {
  const target = (mobileHash ?? "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(target)) return false;
  const cleanTen = enteredPhoneRaw.replace(/\D/g, "").slice(-10);
  if (!/^[6-9]\d{9}$/.test(cleanTen)) return false;
  const hashes = await Promise.all([
    sha256Hex(cleanTen),
    sha256Hex(`91${cleanTen}`),
    sha256Hex(`+91${cleanTen}`),
  ]);
  return hashes.includes(target);
}
