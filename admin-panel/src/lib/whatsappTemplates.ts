export const PRE_DUE_TEMPLATE_NAME = "kgn_balaji_emi_pre_reminder";
export const OVERDUE_PENALTY_TEMPLATE_NAME = "kgn_balaji_emi_overdue_penalty";

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length > 10) return `91${digits.slice(-10)}`;
  return "";
}

function formatDateDdMmYyyy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function formatInrPlain(paise: number): string {
  const roundedInr = Math.round(Math.max(0, paise) / 100);
  return `₹${roundedInr.toLocaleString("en-IN")}`;
}

export function buildPreDueWhatsAppText(input: {
  borrowerName: string;
  emiIndex: number;
  totalEmis: number;
  dueDateIso: string;
  daysUntilDue: number;
  installmentPaise: number;
  supportPhone: string;
}): string {
  const name = input.borrowerName.trim() || "ग्राहक";
  const emiLabel = `${input.emiIndex + 1}/${Math.max(1, input.totalEmis)}`;
  const timingLabel =
    input.daysUntilDue <= 0
      ? "आज शेवटची तारीख"
      : input.daysUntilDue === 1
        ? "उद्या देय"
        : `${input.daysUntilDue} दिवसांत देय`;
  const dueDateLabel = formatDateDdMmYyyy(input.dueDateIso);
  const amountLabel = formatInrPlain(input.installmentPaise);
  const contactLabel = input.supportPhone.trim() || "KGN & Balaji Finance";

  return [
    `*KGN & Balaji Finance - हप्ता स्मरणपत्र*`,
    `नमस्कार *${name}*,`,
    `आपल्या आगामी EMI हप्त्याची माहिती खालीलप्रमाणे आहे:`,
    `• हप्ता क्रमांक : *${emiLabel}*`,
    `• देय स्थिती : *${timingLabel}*`,
    `• देय तारीख : *${dueDateLabel}*`,
    `• हप्ता रक्कम : *${amountLabel}*`,
    `कृपया वेळेवर हप्ता भरावा जेणेकरून विलंब शुल्क लागणार नाही.`,
    `मदतीसाठी संपर्क : ${contactLabel} वर कॉल करा.`,
  ].join("\n");
}

export function buildOverdueWhatsAppText(input: {
  borrowerName: string;
  emiIndex: number;
  totalEmis: number;
  dueDateIso: string;
  installmentPaise: number;
  penaltyPaise: number;
  dailyPenaltyPaise: number;
  penaltyDays: number;
  supportPhone: string;
}): string {
  const name = input.borrowerName.trim() || "ग्राहक";
  const emiLabel = `${input.emiIndex + 1}/${Math.max(1, input.totalEmis)}`;
  const dueDateLabel = formatDateDdMmYyyy(input.dueDateIso);
  const amountLabel = formatInrPlain(input.installmentPaise);
  const penaltyLabel =
    input.penaltyPaise > 0
      ? `${formatInrPlain(input.penaltyPaise)} (${input.penaltyDays} दिवस उशीर)`
      : `${formatInrPlain(0)} (उद्यापासून ${formatInrPlain(input.dailyPenaltyPaise)}/दिवस दंड)`;
  const totalLabel = formatInrPlain(input.installmentPaise + input.penaltyPaise);
  const contactLabel = input.supportPhone.trim() || "KGN & Balaji Finance";

  return [
    `*KGN & Balaji Finance - थकीत हप्ता व दंड सूचना*`,
    `महत्त्वाची सूचना *${name}*,`,
    `आपला हप्ता 24 तासांनंतरही थकीत आहे. तपशील खालीलप्रमाणे:`,
    `• हप्ता क्रमांक : *${emiLabel}*`,
    `• मूळ देय तारीख : *${dueDateLabel}*`,
    `• हप्ता रक्कम : *${amountLabel}*`,
    `• विलंब शुल्क : *${penaltyLabel}*`,
    `• *एकूण देय रक्कम : ${totalLabel}*`,
    `पुढील विलंब शुल्क टाळण्यासाठी व खाते सक्रिय राहण्यासाठी कृपया आजच रक्कम भरावी.`,
    `मदतीसाठी संपर्क : ${contactLabel} वर कॉल करा.`,
  ].join("\n");
}

export function buildWhatsAppSendUrl(phone: string, text: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  if (!digits) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
