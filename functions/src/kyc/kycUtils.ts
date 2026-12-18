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

export function validatePanNumber(raw: string): string {
  const pan = raw.trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    throw new Error("Enter a valid 10-character PAN (e.g. ABCDE1234F)");
  }
  return pan;
}

export interface AadhaarAutoFillProfile {
  name: string;
  address: string;
  village: string;
  gender: string;
  dob: string;
  aadhaarMasked: string;
}

export function buildSandboxAadhaarProfile(
  aadhaar12: string,
): AadhaarAutoFillProfile {
  const masked = `XXXX-XXXX-${aadhaar12.slice(-4)}`;
  const isRiskZoneSample = aadhaar12.endsWith("9999");
  return {
    name: isRiskZoneSample ? "Emulator Test Borrower" : "Verified KYC Borrower",
    address: isRiskZoneSample
      ? "Lane 4, Sanjay Nagar, Sangli 416416"
      : "Station Road, Miraj, Sangli 416410",
    village: isRiskZoneSample ? "Sanjay Nagar" : "Miraj",
    gender: "M",
    dob: "1994-06-15",
    aadhaarMasked: masked,
  };
}
