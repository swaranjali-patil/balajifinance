import assert from "node:assert/strict";
import {
  calculateFlatTotalPaise,
  computeInstallmentPenalty,
  daysUntilDue,
  findMatchingRedZones,
  schedule,
} from "./src/lib/schedule.ts";
import { buildExcelXmlWorkbook } from "./src/lib/formatters.ts";
import {
  buildOverdueWhatsAppText,
  buildPreDueWhatsAppText,
  buildWhatsAppSendUrl,
} from "./src/lib/whatsappTemplates.ts";
import {
  trFrequency,
  trKycStatus,
  trLoanStatus,
  trRole,
} from "./src/lib/i18nLabels.ts";
import {
  bounceStatusText,
  escapeHtml,
  formatDateTimeIst,
} from "./src/lib/formatters.ts";
import {
  buildQuickEkycGeneratePayload,
  buildQuickEkycSubmitPayload,
  buildSandboxAadhaarResult,
  buildVaultSummary,
  checkAadhaarMobileMatch,
  extractAadhaarMobileSuffix,
  matchesUnsaltedMobileHash,
  mergeVaultFields,
  parseQuickEkycGenerateResponse,
  parseQuickEkycSubmitResponse,
  sha256Hex,
  validateAadhaar12,
} from "./src/lib/quickekyc.ts";

const monthlyRows = schedule(10001, 3, "2028-01-31", "monthly");
assert.equal(
  monthlyRows.reduce((a, b) => a + b.amount, 0),
  10001,
);
assert.equal(monthlyRows[1].date, "2028-02-29");
assert.equal(monthlyRows[2].date, "2028-03-31");
assert.throws(() => schedule(3, 0, ""));

const weekly25k = schedule(2500000, 10, "2027-01-02", "weekly");
assert.equal(weekly25k.length, 10);
assert.equal(weekly25k[0].amount, 250000);
assert.equal(weekly25k[1].date, "2027-01-09");
assert.equal(weekly25k[9].date, "2027-03-06");

const eightDayRows = schedule(2500000, 10, "2027-01-01", "every_8_days");
assert.equal(eightDayRows[1].date, "2027-01-09");
assert.equal(eightDayRows[2].date, "2027-01-17");

const mini5kRows = schedule(500000, 10, "2027-01-01", "every_8_days");
assert.equal(mini5kRows[0].amount, 50000);
assert.equal(
  computeInstallmentPenalty("2027-01-01", false, "2027-01-04", 1, 5000).penaltyPaise,
  10000,
);

assert.equal(calculateFlatTotalPaise(1000000, 12, 6, "monthly"), 1060000);
assert.throws(() => calculateFlatTotalPaise(0, 12, 6));

// 1-day grace & Rs 250/day penalty verification
const dueDay = computeInstallmentPenalty("2027-01-14", false, "2027-01-14", 1, 25000);
assert.equal(dueDay.inGrace, false);
assert.equal(dueDay.penaltyPaise, 0);

const graceDay = computeInstallmentPenalty("2027-01-14", false, "2027-01-15", 1, 25000);
assert.equal(graceDay.inGrace, true);
assert.equal(graceDay.penaltyPaise, 0);

const twoDaysLate = computeInstallmentPenalty("2027-01-14", false, "2027-01-17", 1, 25000);
assert.equal(twoDaysLate.inGrace, false);
assert.equal(twoDaysLate.penaltyDays, 2);
assert.equal(twoDaysLate.penaltyPaise, 50000);

const paidOverride = computeInstallmentPenalty("2027-01-14", true, "2027-01-20", 1, 25000);
assert.equal(paidOverride.penaltyPaise, 0);

assert.deepEqual(
  findMatchingRedZones("House 12, Sanjay Nagar, Sangli", [
    "Sanjay Nagar",
    "Ahilya Nagar",
    "Kavthe Piran",
  ]),
  ["Sanjay Nagar"],
);

const excelXml = buildExcelXmlWorkbook([
  { name: "Payments & P&L", headers: ["Loan", "Amount"], rows: [["L1", 2500]] },
]);
assert.match(excelXml, /<Workbook/);
assert.match(excelXml, /ss:Type="Number">2500/);

assert.equal(daysUntilDue("2027-01-19", "2027-01-17"), 2);
assert.equal(daysUntilDue("2027-01-17", "2027-01-17"), 0);
assert.equal(daysUntilDue("2027-01-16", "2027-01-17"), -1);

const preDueMsg = buildPreDueWhatsAppText({
  borrowerName: "Ramesh",
  emiIndex: 0,
  totalEmis: 10,
  dueDateIso: "2027-01-19",
  daysUntilDue: 2,
  installmentPaise: 250000,
  supportPhone: "9898989898",
});
assert.match(preDueMsg, /19-01-2027/);
assert.match(preDueMsg, /₹2,500/);
assert.match(buildWhatsAppSendUrl("9876543210", preDueMsg), /^https:\/\/wa\.me\/919876543210\?text=/);

const overdueMsg = buildOverdueWhatsAppText({
  borrowerName: "Ramesh",
  emiIndex: 0,
  totalEmis: 10,
  dueDateIso: "2027-01-15",
  installmentPaise: 250000,
  penaltyPaise: 25000,
  dailyPenaltyPaise: 25000,
  penaltyDays: 1,
  supportPhone: "9898989898",
});
assert.match(overdueMsg, /₹2,750/);

assert.equal(trRole("super_admin", "mr"), "सुपर अॅडमिन");
assert.equal(trRole("super_admin", "en"), "Super Admin");
assert.equal(trLoanStatus("pending_approval", "mr"), "मंजुरी प्रलंबित");
assert.equal(trFrequency("every_8_days", "mr"), "दर ८ दिवसांनी");
assert.equal(trKycStatus("verified", "mr"), "पडताळलेले");
assert.equal(formatDateTimeIst(null, "mr"), "प्रलंबित");
assert.equal(
  bounceStatusText(
    {
      loan: "L1",
      uid: "u1",
      index: 0,
      amount: 250000,
      kind: "paid",
      hours: 24,
      created: null,
      by: "staff",
    },
    {},
    Date.now(),
    "mr",
  ).label,
  "प्राप्त",
);

// QuickEKYC Aadhaar v2 payload, response, red-zone & Spark vault helpers
assert.equal(validateAadhaar12("1234 5678 9012").masked, "XXXX-XXXX-9012");
const mergedVault = mergeVaultFields(
  { apiKey: "old-key-1111" },
  { apiKey: "new-key-7168" },
  ["apiKey"],
);
const aadhaarSummary = buildVaultSummary(
  "aadhaar_kyc",
  "live",
  mergedVault,
  "2026-12-17T06:00:00Z",
);
assert.equal(aadhaarSummary.configured, true);
assert.equal(aadhaarSummary.primaryPreview, "••••7168");

assert.deepEqual(buildQuickEkycGeneratePayload("test_key_7168", "123456789012"), {
  key: "test_key_7168",
  id_number: "123456789012",
});
const genParsed = parseQuickEkycGenerateResponse({
  status_code: 200,
  status: "success",
  message: "OTP sent successfully",
  request_id: "req_abc_123",
});
assert.equal(genParsed.requestId, "req_abc_123");

assert.deepEqual(
  buildQuickEkycSubmitPayload("test_key_7168", "req_abc_123", "123456"),
  {
    key: "test_key_7168",
    request_id: "req_abc_123",
    otp: "123456",
  },
);

const submitParsed = parseQuickEkycSubmitResponse(
  {
    status_code: 200,
    status: "success",
    message: "Aadhaar verified successfully",
    data: {
      full_name: "JOHN DOE",
      gender: "M",
      dob: "1990-01-01",
      address: "123 Main Street, Sanjay Nagar, Sangli, Maharashtra, 416416",
      mobile: "XXXXXX1234",
      profile_image: "base64_or_image_url_if_available",
    },
  },
  "XXXX-XXXX-9012",
  ["Sanjay Nagar", "Ahilya Nagar"],
);
assert.equal(submitParsed.profile.name, "JOHN DOE");
assert.equal(submitParsed.profile.gender, "M");
assert.equal(submitParsed.profile.aadhaarMobile, "XXXXXX1234");
assert.equal(submitParsed.profile.profileImage, undefined);
assert.deepEqual(submitParsed.redZoneMatched, ["Sanjay Nagar"]);

// Aadhaar-registered mobile cross-check rejects mismatched SIM numbers and accepts matching suffix / hash / last_digits
assert.equal(extractAadhaarMobileSuffix("XXXXXX1234"), "1234");
assert.equal(extractAadhaarMobileSuffix("91XXXXXX1234"), "1234");
assert.equal(checkAadhaarMobileMatch("9876541234", "XXXXXX1234").status, "matched");
assert.equal(checkAadhaarMobileMatch("8766020070", "XXXXXX1234").status, "mismatch");
assert.equal(checkAadhaarMobileMatch("9960904626", "4626").status, "matched");
assert.equal(checkAadhaarMobileMatch("8766020070", "4626").status, "mismatch");
assert.equal(checkAadhaarMobileMatch("8766020070", "").status, "unavailable");

const sampleHash = await sha256Hex("9960904626");
assert.equal(await matchesUnsaltedMobileHash("9960904626", sampleHash), true);
assert.equal(await matchesUnsaltedMobileHash("8766020070", sampleHash), false);

const parsedLastDigits = parseQuickEkycSubmitResponse(
  {
    status_code: 200,
    status: "success",
    data: {
      full_name: "TEST USER",
      gender: "M",
      address: "Miraj, Sangli",
      last_digits: "4626",
      mobile_hash: sampleHash,
    },
  },
  "XXXX-XXXX-8971",
  ["Sanjay Nagar"],
);
assert.equal(parsedLastDigits.profile.aadhaarMobile, "4626");
assert.equal(parsedLastDigits.profile.mobileHash, sampleHash);
assert.throws(
  () =>
    parseQuickEkycGenerateResponse({
      status_code: 200,
      data: { if_number: false, otp_sent: false },
    }),
  /No mobile number is registered/,
);

const withPhoto = parseQuickEkycSubmitResponse(
  {
    status_code: 200,
    status: "success",
    data: {
      full_name: "SEEMA PATIL",
      gender: "F",
      address: "Station Road, Miraj, 416410",
      profile_image: "/9j/4AAQSkZJRg==",
    },
  },
  "XXXX-XXXX-4321",
  ["Sanjay Nagar"],
);
assert.equal(withPhoto.profile.profileImage, "data:image/jpeg;base64,/9j/4AAQSkZJRg==");
assert.deepEqual(buildSandboxAadhaarResult("111122229999", ["Sanjay Nagar"]).redZoneMatched, [
  "Sanjay Nagar",
]);
assert.equal(escapeHtml("<script>alert('x')</script>"), "&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");

console.log("EMI, penalty, Red-Zone, Excel, WhatsApp template, QuickEKYC, and i18n tests passed");
