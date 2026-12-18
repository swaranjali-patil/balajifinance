export type UiLang = "en" | "mr";

export function trText(lang: UiLang, en: string, mr: string): string {
  return lang === "mr" ? mr : en;
}

const ROLE_LABELS: Record<string, { en: string; mr: string }> = {
  super_admin: { en: "Super Admin", mr: "सुपर अॅडमिन" },
  manager: { en: "Manager", mr: "व्यवस्थापक" },
  collector: { en: "Collector", mr: "वसुली प्रतिनिधी" },
  support: { en: "Support", mr: "मदत कक्ष" },
};

const KYC_STATUS_LABELS: Record<string, { en: string; mr: string }> = {
  pending: { en: "Pending", mr: "प्रलंबित" },
  submitted: { en: "Submitted", mr: "सादर केले" },
  verified: { en: "Verified", mr: "पडताळलेले" },
  rejected: { en: "Rejected", mr: "नाकारलेले" },
};

const LOAN_STATUS_LABELS: Record<string, { en: string; mr: string }> = {
  pending_approval: { en: "Pending Approval", mr: "मंजुरी प्रलंबित" },
  approved: { en: "Approved", mr: "मंजूर" },
  disbursed: { en: "Disbursed", mr: "वितरित" },
  active: { en: "Active", mr: "सक्रिय" },
  closed: { en: "Closed", mr: "बंद" },
};

const FREQUENCY_LABELS: Record<string, { en: string; mr: string }> = {
  every_8_days: { en: "Every 8 days", mr: "दर ८ दिवसांनी" },
  weekly: { en: "Weekly", mr: "साप्ताहिक" },
  monthly: { en: "Monthly", mr: "मासिक" },
};

const AUTOPAY_LABELS: Record<string, { en: string; mr: string }> = {
  pending: { en: "Pending", mr: "प्रलंबित" },
  active: { en: "Active", mr: "सक्रिय" },
  cancelled: { en: "Cancelled", mr: "रद्द" },
};

const PURPOSE_LABELS: Record<string, { en: string; mr: string }> = {
  Medical: { en: "Medical", mr: "वैद्यकीय उपचार" },
  Business: { en: "Business", mr: "व्यवसाय" },
  Agriculture: { en: "Agriculture", mr: "शेती" },
  Education: { en: "Education", mr: stringFallback("शिक्षण") },
  "Family Need": { en: "Family Need", mr: "कौटुंबिक गरज" },
  Other: { en: "Other", mr: "इतर" },
};

function stringFallback(s: string): string {
  return s;
}

const GENDER_LABELS: Record<string, { en: string; mr: string }> = {
  Male: { en: "Male", mr: "पुरुष" },
  Female: { en: "Female", mr: "स्त्री" },
  Other: { en: "Other", mr: "इतर" },
};

const RELATION_LABELS: Record<string, { en: string; mr: string }> = {
  Family: { en: "Family", mr: "कुटुंब" },
  "Friend 1": { en: "Friend 1", mr: "मित्र १" },
  "Friend 2": { en: "Friend 2", mr: "मित्र २" },
};

const PAYMENT_MODE_LABELS: Record<string, { en: string; mr: string }> = {
  cash: { en: "Cash", mr: "रोख" },
  upi: { en: "UPI", mr: "UPI" },
  autopay: { en: "UPI AutoPay", mr: "UPI ऑटोपे" },
  cheque: { en: "Cheque", mr: "धनादेश" },
  gateway: { en: "Gateway", mr: "ऑनलाइन गेटवे" },
};

const INSTALL_STATUS_LABELS: Record<string, { en: string; mr: string }> = {
  active: { en: "Active", mr: "सक्रिय" },
  uninstalled_or_revoked: { en: "Uninstalled / Revoked", mr: "अॅप काढलेले / रद्द" },
};

const EXPENSE_CATEGORY_LABELS: Record<string, { en: string; mr: string }> = {
  Operations: { en: "Operations", mr: "कार्यालयीन खर्च" },
  "API & SMS": { en: "API & SMS", mr: "API व SMS" },
  Salary: { en: "Salary", mr: "पगार" },
  Marketing: { en: "Marketing", mr: "जाहिरात" },
  Other: { en: "Other", mr: "इतर" },
};

const DOC_LABELS: Record<string, { en: string; mr: string }> = {
  aadhaarFront: { en: "Aadhaar Front", mr: "आधार पुढील बाजू" },
  aadhaarBack: { en: "Aadhaar Back", mr: "आधार मागील बाजू" },
  pan: { en: "PAN Card", mr: "पॅन कार्ड" },
  selfie: { en: "Live Photo", mr: "थेट फोटो" },
  livePhoto: { en: "Live Photo", mr: "थेट फोटो" },
};

function lookupLabel(
  table: Record<string, { en: string; mr: string }>,
  key: string | undefined,
  lang: UiLang,
  fallback = "—",
): string {
  if (!key) return fallback;
  const match = table[key];
  if (match) return lang === "mr" ? match.mr : match.en;
  return key;
}

export const trRole = (role: string | undefined, lang: UiLang) =>
  lookupLabel(ROLE_LABELS, role, lang);

export const trKycStatus = (status: string | undefined, lang: UiLang) =>
  lookupLabel(KYC_STATUS_LABELS, status ?? "pending", lang);

export const trLoanStatus = (status: string | undefined, lang: UiLang) =>
  lookupLabel(LOAN_STATUS_LABELS, status ?? "active", lang);

export const trFrequency = (freq: string | undefined, lang: UiLang) =>
  lookupLabel(FREQUENCY_LABELS, freq ?? "monthly", lang);

export const trAutoPay = (status: string | undefined, lang: UiLang) =>
  lookupLabel(AUTOPAY_LABELS, status ?? "pending", lang);

export const trPurpose = (purpose: string | undefined, lang: UiLang) =>
  lookupLabel(PURPOSE_LABELS, purpose, lang);

export const trGender = (gender: string | undefined, lang: UiLang) =>
  lookupLabel(GENDER_LABELS, gender, lang);

export const trRelation = (relation: string | undefined, lang: UiLang) =>
  lookupLabel(RELATION_LABELS, relation, lang);

export const trPaymentMode = (mode: string | undefined, lang: UiLang) =>
  lookupLabel(PAYMENT_MODE_LABELS, mode, lang, "");

export const trInstallStatus = (status: string | undefined, lang: UiLang) =>
  lookupLabel(INSTALL_STATUS_LABELS, status ?? "active", lang);

export const trExpenseCategory = (cat: string | undefined, lang: UiLang) =>
  lookupLabel(EXPENSE_CATEGORY_LABELS, cat, lang);

export const trDocLabel = (key: string | undefined, lang: UiLang) =>
  lookupLabel(DOC_LABELS, key, lang);
