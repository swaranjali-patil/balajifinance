import { useState } from "react";
import { Printer } from "lucide-react";
import { Badge } from "../../components/Badge";
import { Modal } from "../../components/Modal";
import {
  escapeHtml,
  eventKey,
  formatInr,
  loanBalancePaise,
  todayIst,
} from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import {
  trFrequency,
  trLoanStatus,
  trPaymentMode,
  trPurpose,
} from "../../lib/i18nLabels";
import {
  printMarathiApplicationForm,
  printMarathiClosureUndertaking,
} from "../../lib/printForms";
import { computeInstallmentPenalty } from "../../lib/schedule";
import type {
  CompanySettings,
  Customer,
  EventKind,
  Loan,
  LoanEvent,
  LoanStatus,
  PaymentMode,
} from "../../types/domain";

interface LoanDetailModalProps {
  loan: Loan;
  customer?: Customer;
  customerName: string;
  companySettings: CompanySettings;
  defaultGraceDays: number;
  defaultDailyPenaltyPaise: number;
  events: Record<string, LoanEvent>;
  busy: boolean;
  error: string;
  onUpdateLoanStatus: (loanId: string, status: LoanStatus) => Promise<boolean>;
  onRecordEvent: (
    loan: Loan,
    index: number,
    kind: EventKind,
    options?: {
      mode?: PaymentMode;
      reference?: string;
      penaltyPaise?: number;
    },
  ) => Promise<boolean>;
  onClose: () => void;
}

export function LoanDetailModal({
  loan,
  customer,
  customerName,
  companySettings,
  defaultGraceDays,
  defaultDailyPenaltyPaise,
  events,
  busy,
  error,
  onUpdateLoanStatus,
  onRecordEvent,
  onClose,
}: LoanDetailModalProps) {
  const { lang, tr } = useI18n();
  const [pendingAction, setPendingAction] = useState<{
    index: number;
    kind: EventKind;
    penaltyPaise: number;
  } | null>(null);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [reference, setReference] = useState("");
  const [includePenalty, setIncludePenalty] = useState(true);

  const outstanding = loanBalancePaise(loan);
  const canRecordEmis =
    loan.status !== "pending_approval" &&
    loan.status !== "approved" &&
    loan.status !== "closed";
  const isLoanSettled = outstanding === 0 || loan.status === "closed";
  const today = todayIst();
  const graceDays = loan.graceDays ?? defaultGraceDays;
  const dailyPenaltyPaise = loan.dailyPenaltyPaise ?? defaultDailyPenaltyPaise;

  function printAgreementAndReceipt() {
    const popup = window.open("", "_blank", "width=760,height=900");
    if (!popup) return;
    const rate = loan.interestRateAnnual ?? 18;
    const annualInterest = Math.round((loan.principal * rate) / 100);
    const rowsHtml = loan.rows
      .map(
        (r, i) =>
          `<tr><td>#${i + 1}</td><td>${escapeHtml(r.date)}</td><td>${escapeHtml(formatInr(r.amount))}</td><td>${escapeHtml(r.paid ? tr("Paid", "जमा") : tr("Pending", "प्रलंबित"))}</td></tr>`,
      )
      .join("");
    const safeName = escapeHtml(customerName);
    const safeCompany = escapeHtml(companySettings.name);
    const safeCompanyMeta = escapeHtml(
      `${companySettings.address} · ${tr("License", "परवाना")}: ${companySettings.licenseNumber} · Ph: ${companySettings.phone}`,
    );
    const safeConsent = escapeHtml(
      loan.consentText ?? companySettings.consentTemplate,
    );
    const safeFrequency = escapeHtml(
      trFrequency(loan.frequency ?? "monthly", lang),
    );

    popup.document.write(`<!doctype html>
<html><head><title>${escapeHtml(tr("Loan Consent & Statutory Receipt", "कर्ज संमती व वैधानिक पावती"))} - ${safeName}</title>
<style>
  body { font-family: "Noto Sans Devanagari", "Segoe UI", sans-serif; padding: 32px; color: #132943; }
  .head { display:flex; align-items:center; gap:14px; border-bottom:2px solid #007967; padding-bottom:14px; }
  img { width:56px; height:56px; border-radius:999px; }
  h1 { margin:0; font-size:20px; }
  .meta { margin:16px 0; display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px; }
  .box { border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin:14px 0; font-size:13px; line-height:1.5; }
  table { width:100%; border-collapse:collapse; margin-top:14px; font-size:13px; }
  th,td { border:1px solid #cbd5e1; padding:8px; text-align:left; }
  th { background:#f1f5f9; }
  .sign { margin-top:42px; display:flex; justify-content:space-between; font-size:13px; }
</style></head><body>
<div class="head">
  <img src="${escapeHtml(window.location.origin)}/profile-logo.png" alt="Logo"/>
  <div><h1>${safeCompany}</h1><div>${safeCompanyMeta}</div></div>
</div>
<div class="meta">
  <div><b>${escapeHtml(tr("Borrower", "कर्जदार"))}:</b> ${safeName}</div>
  <div><b>${escapeHtml(tr("Loan ID", "कर्ज क्रमांक"))}:</b> ${escapeHtml(loan.id)}</div>
  <div><b>${escapeHtml(tr("Sanctioned Principal", "मंजूर मुद्दल"))}:</b> ${escapeHtml(formatInr(loan.principal))}</div>
  <div><b>${escapeHtml(tr("Net Disbursed", "निव्वळ वितरण"))}:</b> ${escapeHtml(formatInr(loan.disbursedPaise ?? loan.principal))}</div>
  <div><b>${escapeHtml(tr("Schedule", "वेळापत्रक"))}:</b> ${safeFrequency} (${loan.rows.length} ${escapeHtml(tr("EMIs", "हप्ते"))})</div>
  <div><b>${escapeHtml(tr("Statutory Interest", "वैधानिक व्याजदर"))} (${rate}% p.a.):</b> ${escapeHtml(formatInr(annualInterest))} / ${escapeHtml(tr("year", "वर्ष"))}</div>
</div>
<div class="box"><b>${escapeHtml(tr("Borrower Consent & Terms", "कर्जदाराची संमती व अटी"))}:</b><br/>${safeConsent}<br/><br/><b>${escapeHtml(tr("Digital Consent", "डिजिटल संमती"))}:</b> ${escapeHtml(loan.consentAccepted ? tr("Accepted in Customer App", "ग्राहक अॅपवर मंजूर") : tr("Physical Signature Required", "प्रत्यक्ष स्वाक्षरी आवश्यक"))}</div>
<table><thead><tr><th>${escapeHtml(tr("EMI", "हप्ता"))}</th><th>${escapeHtml(tr("Due Date", "देय तारीख"))}</th><th>${escapeHtml(tr("Amount", "रक्कम"))}</th><th>${escapeHtml(tr("Status", "स्थिती"))}</th></tr></thead><tbody>${rowsHtml}</tbody></table>
<div class="sign"><div>${escapeHtml(tr("Borrower Signature", "कर्जदार स्वाक्षरी"))}: ______________________</div><div>${escapeHtml(tr("Authorized Signatory", "अधिकृत स्वाक्षरी"))} (${safeCompany}): ______________________</div></div>
<script>window.print();</script>
</body></html>`);
    popup.document.close();
  }

  return (
    <>
      <Modal
        title={customerName}
        subtitle={tr(
          `Sanctioned ${formatInr(loan.principal)} · Disbursed ${formatInr(loan.disbursedPaise ?? loan.principal)} · Outstanding ${formatInr(outstanding)}`,
          `मंजूर ${formatInr(loan.principal)} · वितरित ${formatInr(loan.disbursedPaise ?? loan.principal)} · थकीत ${formatInr(outstanding)}`,
        )}
        onClose={onClose}
        disabled={busy}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">
              {trLoanStatus(loan.status ?? "active", lang)}
            </Badge>
            <Badge tone="info">
              {trFrequency(loan.frequency ?? "monthly", lang)}
            </Badge>
            <Badge tone={loan.consentAccepted ? "success" : "neutral"}>
              {loan.consentAccepted
                ? tr("Consent Signed", "संमती स्वाक्षरीकृत")
                : tr("Consent Pending", "संमती प्रलंबित")}
            </Badge>
            <span className="text-slate-600">
              {tr("Grace:", "सवलत:")} {graceDays}
              {tr("d", " दिवस")} · {tr("Penalty:", "दंड:")}{" "}
              {formatInr(dailyPenaltyPaise)}/{tr("day", "दिवस")}
              {loan.disbursedAtIso
                ? ` · ${tr("Start:", "सुरुवात:")} ${loan.disbursedAtIso}`
                : ""}
              {loan.loanPurpose ? ` · ${trPurpose(loan.loanPurpose, lang)}` : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {loan.status === "pending_approval" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onUpdateLoanStatus(loan.id, "approved")}
                className="rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {tr("Approve Loan", "कर्ज मंजूर करा")}
              </button>
            ) : null}
            {loan.status === "approved" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onUpdateLoanStatus(loan.id, "active")}
                className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {tr("Mark Disbursed", "वितरित नोंदवा")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={printAgreementAndReceipt}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Printer size={13} /> {tr("Consent / Receipt", "संमती / पावती")}
            </button>
            {customer ? (
              <button
                type="button"
                onClick={() =>
                  printMarathiApplicationForm({
                    company: companySettings,
                    customer,
                    loan,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Printer size={13} /> {tr("Marathi Form", "मराठी अर्ज")}
              </button>
            ) : null}
            <button
              type="button"
              disabled={!isLoanSettled}
              title={
                !isLoanSettled
                  ? tr(
                      "Available once all EMIs are settled",
                      "सर्व हप्ते जमा झाल्यावर उपलब्ध होईल",
                    )
                  : undefined
              }
              onClick={() =>
                printMarathiClosureUndertaking({
                  company: companySettings,
                  customer,
                  customerName,
                  loan,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer size={13} /> {tr("Closure PDF", "कर्ज समाप्ती PDF")}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {loan.rows.map((row, index) => {
            const isBounced = Boolean(
              events[eventKey(loan.id, index, "bounce")],
            );
            const paidEvent = events[eventKey(loan.id, index, "paid")];
            const penalty = computeInstallmentPenalty(
              row.date,
              row.paid,
              today,
              graceDays,
              dailyPenaltyPaise,
            );

            return (
              <div
                key={`${row.date}-${index}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {tr("EMI", "हप्ता")} #{index + 1} · {formatInr(row.amount)}
                    {penalty.penaltyPaise > 0 ? (
                      <span className="ml-2 text-xs font-bold text-rose-700">
                        + {formatInr(penalty.penaltyPaise)}{" "}
                        {tr("penalty", "विलंब शुल्क")} ({penalty.penaltyDays}
                        {tr("d", " दिवस")})
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tr("Due", "देय तारीख")} {row.date}
                    {paidEvent?.mode
                      ? ` · ${tr("Paid via", "भरणा माध्यम:")} ${trPaymentMode(paidEvent.mode, lang)}`
                      : ""}
                    {paidEvent?.penaltyPaise
                      ? ` (+${formatInr(paidEvent.penaltyPaise)} ${tr("late fee", "दंड")})`
                      : ""}
                  </div>
                </div>

                {row.paid ? (
                  <Badge tone="success">{tr("Paid", "जमा")}</Badge>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {penalty.inGrace ? (
                      <Badge tone="warning">
                        {tr("Grace day (Retry)", "सवलत दिवस (पुनःप्रयत्न)")}
                      </Badge>
                    ) : penalty.penaltyDays > 0 ? (
                      <Badge tone="danger">
                        {tr(
                          `Late ${penalty.daysPastDue}d`,
                          `${penalty.daysPastDue} दिवस उशीर`,
                        )}
                      </Badge>
                    ) : null}

                    {isBounced ? (
                      <Badge tone="warning">{tr("Returned", "बाऊन्स / परत")}</Badge>
                    ) : canRecordEmis ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setPendingAction({
                            index,
                            kind: "bounce",
                            penaltyPaise: 0,
                          })
                        }
                        className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        {tr("Mark returned", "बाऊन्स नोंदवा")}
                      </button>
                    ) : null}

                    {canRecordEmis ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setMode("cash");
                          setReference("");
                          setIncludePenalty(penalty.penaltyPaise > 0);
                          setPendingAction({
                            index,
                            kind: "paid",
                            penaltyPaise: penalty.penaltyPaise,
                          });
                        }}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {tr("Record payment", "हप्ता जमा करा")}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {error ? (
          <p role="alert" className="mt-3 text-sm font-medium text-rose-700">
            {error}
          </p>
        ) : null}
      </Modal>

      {pendingAction ? (
        <Modal
          title={
            pendingAction.kind === "paid"
              ? tr("Confirm EMI payment", "हप्ता भरणा निश्चित करा")
              : tr("Mark EMI payment returned", "हप्ता बाऊन्स नोंदवा")
          }
          onClose={() => setPendingAction(null)}
          disabled={busy}
        >
          <div className="space-y-4 text-sm text-slate-700">
            <p>
              {pendingAction.kind === "paid"
                ? tr("Confirm receipt for", "रक्कम जमा झाल्याची खात्री करा:")
                : tr("Mark payment returned for", "हप्ता परत आल्याची नोंद करा:")}{" "}
              <strong>
                {formatInr(loan.rows[pendingAction.index].amount)}
              </strong>{" "}
              · {customerName} · {loan.rows[pendingAction.index].date}
            </p>

            {pendingAction.kind === "paid" ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="block text-xs font-semibold text-slate-700">
                  {tr(
                    "Payment Mode (Cash Override stops penalties immediately)",
                    "भरण्याचे माध्यम (रोख भरणा केल्यास दंड तात्काळ थांबतो)",
                  )}
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as PaymentMode)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal"
                  >
                    <option value="cash">
                      {tr("Cash (Office / Collector)", "रोख (कार्यालय / वसुली)")}
                    </option>
                    <option value="upi">UPI</option>
                    <option value="autopay">
                      {tr("UPI AutoPay", "UPI ऑटोपे")}
                    </option>
                    <option value="cheque">{tr("Cheque", "धनादेश")}</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  {tr(
                    "Receipt / UTR / Reference (optional)",
                    "पावती / UTR / संदर्भ क्रमांक (ऐच्छिक)",
                  )}
                  <input
                    type="text"
                    placeholder={tr("e.g. CASH-102 or UTR...", "उदा. CASH-102 किंवा UTR...")}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal"
                  />
                </label>

                {pendingAction.penaltyPaise > 0 ? (
                  <label className="flex items-center gap-2 text-xs font-semibold text-rose-800">
                    <input
                      type="checkbox"
                      checked={includePenalty}
                      onChange={(e) => setIncludePenalty(e.target.checked)}
                    />
                    {tr("Include accrued late penalty", "जमा झालेले विलंब शुल्क जोडा")} (
                    {formatInr(pendingAction.penaltyPaise)})
                  </label>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingAction(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {tr("Cancel", "रद्द करा")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const ok = await onRecordEvent(
                    loan,
                    pendingAction.index,
                    pendingAction.kind,
                    pendingAction.kind === "paid"
                      ? {
                          mode,
                          reference,
                          penaltyPaise: includePenalty
                            ? pendingAction.penaltyPaise
                            : 0,
                        }
                      : undefined,
                  );
                  if (ok) {
                    setPendingAction(null);
                    onClose();
                  }
                }}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${
                  pendingAction.kind === "paid"
                    ? "bg-teal-700 hover:bg-teal-800"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {busy
                  ? tr("Saving…", "जतन होत आहे…")
                  : pendingAction.kind === "paid"
                    ? tr("Confirm payment", "भरणा निश्चित करा")
                    : tr("Mark returned", "बाऊन्स नोंदवा")}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
