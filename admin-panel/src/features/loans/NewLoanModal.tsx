import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Modal } from "../../components/Modal";
import { formatInr, todayIst } from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import { trKycStatus, trPurpose } from "../../lib/i18nLabels";
import { findMatchingRedZones } from "../../lib/schedule";
import type { CreateLoanInput } from "../../hooks/useAdminData";
import type {
  CollectionSettings,
  CompanySettings,
  Customer,
  LoanPlanCode,
  LoanStatus,
} from "../../types/domain";

interface NewLoanModalProps {
  customers: Customer[];
  collectionSettings: CollectionSettings;
  companySettings: CompanySettings;
  riskZones: string[];
  busy: boolean;
  error: string;
  onCreate: (input: CreateLoanInput) => Promise<boolean>;
  onClose: () => void;
}

const FIXED_LOAN_PLANS: Record<
  LoanPlanCode,
  {
    code: LoanPlanCode;
    title: string;
    principalPaise: number;
    totalPaise: number;
    termCount: number;
    dailyPenaltyPaise: number;
    defaultFeePaise: number;
    defaultRegFeePaise: number;
  }
> = {
  plan_25k: {
    code: "plan_25k",
    title: "₹25,000 Standard (10 × ₹2,500 · Every 8 Days)",
    principalPaise: 2500000,
    totalPaise: 2500000,
    termCount: 10,
    dailyPenaltyPaise: 25000,
    defaultFeePaise: 150000,
    defaultRegFeePaise: 100000,
  },
  plan_5k: {
    code: "plan_5k",
    title: "₹5,000 Mini (10 × ₹500 · Every 8 Days)",
    principalPaise: 500000,
    totalPaise: 500000,
    termCount: 10,
    dailyPenaltyPaise: 5000,
    defaultFeePaise: 30000,
    defaultRegFeePaise: 20000,
  },
};

function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function nowIstTimestampLocal(): string {
  return new Date()
    .toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" })
    .slice(0, 16)
    .replace(" ", "T");
}

export function NewLoanModal({
  customers,
  collectionSettings,
  companySettings,
  riskZones,
  busy,
  error,
  onCreate,
  onClose,
}: NewLoanModalProps) {
  const { lang, tr } = useI18n();
  const [customerId, setCustomerId] = useState("");
  const [planCode, setPlanCode] = useState<LoanPlanCode>("plan_25k");
  const [initialStatus, setInitialStatus] = useState<LoanStatus>("active");
  const [disbursedAtLocal, setDisbursedAtLocal] = useState(
    nowIstTimestampLocal,
  );
  const [loanPurpose, setLoanPurpose] = useState("Medical");
  const [payoutReference, setPayoutReference] = useState("");

  const plan = FIXED_LOAN_PLANS[planCode];
  const netDisbursedPaise =
    plan.principalPaise - plan.defaultFeePaise - plan.defaultRegFeePaise;
  const firstDueDate = addDaysToIso(disbursedAtLocal.slice(0, 10) || todayIst(), 8);

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const matchedZones = selectedCustomer
    ? findMatchingRedZones(
        `${selectedCustomer.address ?? ""} ${selectedCustomer.village ?? ""}`,
        riskZones,
      )
    : [];
  const isRedZoneBlocked =
    Boolean(selectedCustomer?.redZoneFlagged) || matchedZones.length > 0;
  const isAccountBlocked =
    Boolean(selectedCustomer?.accountFrozen) ||
    selectedCustomer?.kycStatus === "rejected";
  const cannotDisburse = isRedZoneBlocked || isAccountBlocked;

  return (
    <Modal
      title={tr("New Loan (Fixed Product)", "नवीन कर्ज (निश्चित योजना)")}
      onClose={onClose}
      disabled={busy}
    >
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (cannotDisburse) return;
          const ok = await onCreate({
            customerId,
            principalPaise: plan.principalPaise,
            totalPaise: plan.totalPaise,
            disbursedPaise: Math.max(100, netDisbursedPaise),
            feePaise: plan.defaultFeePaise,
            registrationFeePaise: plan.defaultRegFeePaise,
            interestRateAnnual: collectionSettings.statutoryRatePercent || 18,
            termCount: plan.termCount,
            frequency: "every_8_days",
            firstDueDate,
            graceDays: collectionSettings.graceDays,
            dailyPenaltyPaise: plan.dailyPenaltyPaise,
            consentText: companySettings.consentTemplate,
            initialStatus,
            planCode: plan.code,
            loanPurpose,
            disbursedAtIso: `${disbursedAtLocal.replace("T", " ")} IST`,
            payoutReference,
          });
          if (ok) onClose();
        }}
      >
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            {tr(
              "Select Loan Plan (Only 2 Fixed Products)",
              "कर्ज योजना निवडा (फक्त २ निश्चित योजना)",
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(["plan_25k", "plan_5k"] as LoanPlanCode[]).map((code) => {
              const p = FIXED_LOAN_PLANS[code];
              const active = planCode === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setPlanCode(code)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-teal-700 bg-teal-50/70 ring-1 ring-teal-700"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="text-sm font-bold text-slate-900">
                    {formatInr(p.principalPaise)} {tr("Plan", "योजना")}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {p.termCount} × {formatInr(p.totalPaise / p.termCount)} ·{" "}
                    {tr("Every 8 days", "दर ८ दिवसांनी")}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-amber-800">
                    {tr("Late fee:", "विलंब शुल्क:")}{" "}
                    {formatInr(p.dailyPenaltyPaise)}/{tr("day", "दिवस")}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <label className="block text-sm font-semibold text-slate-700">
          {tr("Customer", "ग्राहक")}
          <select
            name="customer"
            required
            value={customerId}
            onChange={(e) => {
              const nextId = e.target.value;
              setCustomerId(nextId);
              const nextCust = customers.find((c) => c.id === nextId);
              if (nextCust?.loanPurpose) setLoanPurpose(nextCust.loanPurpose);
            }}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 focus:border-teal-600 focus:outline-none"
          >
            <option value="">{tr("Select customer", "ग्राहक निवडा")}</option>
            {customers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.phone}{" "}
                {p.registrationId ? `[${p.registrationId}]` : ""} (
                {trKycStatus(p.kycStatus, lang)})
              </option>
            ))}
          </select>
        </label>

        {selectedCustomer && isRedZoneBlocked ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            <div>
              <div className="font-bold">
                {tr(
                  "Blocked: Restricted Red-Zone Customer",
                  "प्रतिबंधित: रेड-झोन क्षेत्रातील ग्राहक",
                )}
              </div>
              <div>
                {tr(
                  "Matches blocked zone",
                  "प्रतिबंधित क्षेत्र आढळले",
                )}
                {matchedZones.length ? ` (${matchedZones.join(", ")})` : ""}.{" "}
                {tr(
                  "Loan issuance is disabled.",
                  "या ग्राहकास कर्ज मंजूर करता येत नाही.",
                )}
              </div>
            </div>
          </div>
        ) : null}

        {selectedCustomer && isAccountBlocked ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
            {selectedCustomer.accountFrozen
              ? tr(
                  "Customer account is currently frozen. Unfreeze the borrower before issuing a loan.",
                  "ग्राहकाचे खाते सध्या फ्रीझ केले आहे. नवीन कर्जापूर्वी ते सुरू करा.",
                )
              : tr(
                  "Customer KYC is rejected. Loan issuance is disabled.",
                  "ग्राहकाची KYC नाकारली आहे. नवीन कर्ज देता येत नाही.",
                )}
          </div>
        ) : selectedCustomer && selectedCustomer.kycStatus !== "verified" ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
            {tr("KYC status is currently", "सध्याची KYC स्थिती:")}{" "}
            <strong>{trKycStatus(selectedCustomer.kycStatus, lang)}</strong>.
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">
            {tr(
              "Exact Disbursement Date & Time (IST)",
              "कर्ज वितरणाची अचूक तारीख व वेळ (IST)",
            )}
            <input
              required
              type="datetime-local"
              value={disbursedAtLocal}
              onChange={(e) => setDisbursedAtLocal(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Loan Purpose", "कर्जाचे कारण")}
            <select
              value={loanPurpose}
              onChange={(e) => setLoanPurpose(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
            >
              {[
                "Medical",
                "Business",
                "Agriculture",
                "Education",
                "Family Need",
                "Other",
              ].map((p) => (
                <option key={p} value={p}>
                  {trPurpose(p, lang)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Initial Loan Status", "सुरुवातीची कर्ज स्थिती")}
            <select
              value={initialStatus}
              onChange={(e) => setInitialStatus(e.target.value as LoanStatus)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
            >
              <option value="active">
                {tr("Active (Disburse Now)", "सक्रिय (तात्काळ वितरण)")}
              </option>
              <option value="pending_approval">
                {tr(
                  "Pending Partner / Owner Approval",
                  "मालक / भागीदार मंजुरी प्रलंबित",
                )}
              </option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr(
              "Owner Approval / Payout Ref (RazorpayX / Bank)",
              "मालक मंजुरी / बँक पेआउट संदर्भ क्रमांक",
            )}
            <input
              type="text"
              value={payoutReference}
              onChange={(e) => setPayoutReference(e.target.value)}
              placeholder={tr(
                "e.g. RZP_X_9812 / Owner OTP verified",
                "उदा. RZP_X_9812 / मालक OTP पडताळणी",
              )}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <div>
            <strong>{tr("Selected:", "निवडलेली योजना:")}</strong>{" "}
            {formatInr(plan.principalPaise)} ({plan.termCount} ×{" "}
            {formatInr(plan.totalPaise / plan.termCount)} ·{" "}
            {tr("Every 8 days", "दर ८ दिवसांनी")}) ·{" "}
            <strong>{tr("First EMI Due:", "पहिला हप्ता:")}</strong> {firstDueDate}{" "}
            (
            {tr(
              `8 days from ${disbursedAtLocal.replace("T", " ")} IST`,
              `${disbursedAtLocal.replace("T", " ")} IST पासून ८ दिवसांनी`,
            )}
            )
          </div>
          <div className="mt-1">
            <strong>{tr("Net Disbursed:", "निव्वळ वितरण:")}</strong>{" "}
            {formatInr(netDisbursedPaise)} ({tr("Fee", "प्रक्रिया शुल्क")}{" "}
            {formatInr(plan.defaultFeePaise)} + {tr("Reg", "नोंदणी शुल्क")}{" "}
            {formatInr(plan.defaultRegFeePaise)}) ·{" "}
            <strong>{tr("Grace:", "सवलत:")}</strong> {collectionSettings.graceDays}
            {tr("d", " दिवस")} · <strong>{tr("Penalty:", "दंड:")}</strong>{" "}
            {formatInr(plan.dailyPenaltyPaise)}/{tr("day", "दिवस")}
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-rose-700">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy || cannotDisburse || !customerId}
          className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
        >
          {busy
            ? tr("Creating…", "तयार होत आहे…")
            : cannotDisburse
              ? tr("Blocked: Customer Not Eligible", "प्रतिबंधित: ग्राहक अपात्र आहे")
              : tr(
                  `Issue ${formatInr(plan.principalPaise)} Loan`,
                  `${formatInr(plan.principalPaise)} कर्ज मंजूर करा`,
                )}
        </button>
      </form>
    </Modal>
  );
}
