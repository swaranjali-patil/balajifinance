import { useState } from "react";
import { Download, FileSpreadsheet, Plus, Printer, Trash2 } from "lucide-react";
import { Badge } from "../../components/Badge";
import {
  bounceStatusText,
  downloadCsv,
  downloadExcelWorkbook,
  escapeHtml,
  formatDateTimeIst,
  formatInr,
  loanBalancePaise,
  todayIst,
} from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import { trExpenseCategory, trPaymentMode } from "../../lib/i18nLabels";
import type { Customer, Expense, Loan, LoanEvent } from "../../types/domain";

interface PnlWindow {
  inflow: number;
  outflow: number;
  net: number;
}

interface ReportsPageProps {
  collectedPaise: number;
  totalDisbursedPaise: number;
  totalFeesPaise: number;
  totalExpensesPaise: number;
  availableCapitalPaise: number;
  dailyPnl: PnlWindow;
  weeklyPnl: PnlWindow;
  monthlyPnl: PnlWindow;
  history: Array<[string, LoanEvent]>;
  expenses: Expense[];
  events: Record<string, LoanEvent>;
  clockMs: number;
  customerMap: Map<string, Customer>;
  loans: Loan[];
  busy: boolean;
  onAddExpense: (input: {
    title: string;
    category: string;
    amountPaise: number;
    date: string;
    notes?: string;
  }) => Promise<boolean>;
  onRemoveExpense: (id: string) => Promise<boolean>;
  onInspectLoan: (loan: Loan) => void;
}

export function ReportsPage({
  collectedPaise,
  totalDisbursedPaise,
  totalFeesPaise,
  totalExpensesPaise,
  availableCapitalPaise,
  dailyPnl,
  weeklyPnl,
  monthlyPnl,
  history,
  expenses,
  events,
  clockMs,
  customerMap,
  loans,
  busy,
  onAddExpense,
  onRemoveExpense,
  onInspectLoan,
}: ReportsPageProps) {
  const { lang, tr } = useI18n();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Operations");
  const [amountRupees, setAmountRupees] = useState("");
  const [date, setDate] = useState(todayIst);
  const [notes, setNotes] = useState("");

  function handleExportPaymentsCsv() {
    downloadCsv(
      "payment-history.csv",
      [
        "Loan ID",
        "Customer",
        "EMI #",
        "Amount INR",
        "Penalty INR",
        "Mode",
        "Reference",
        "Event",
        "UTC Timestamp",
      ],
      history.map(([, ev]) => [
        ev.loan.replace(/[^a-zA-Z0-9_-]/g, ""),
        customerMap.get(ev.uid)?.name ?? ev.uid,
        ev.index + 1,
        (ev.amount / 100).toFixed(2),
        ((ev.penaltyPaise ?? 0) / 100).toFixed(2),
        ev.mode ?? "",
        ev.reference ?? "",
        ev.kind,
        ev.created?.toDate().toISOString() ?? "",
      ]),
    );
  }

  function handleExportExpensesCsv() {
    downloadCsv(
      "expenses-ledger.csv",
      ["Date", "Title", "Category", "Amount INR", "Notes"],
      expenses.map((e) => [
        e.date,
        e.title,
        e.category,
        (e.amountPaise / 100).toFixed(2),
        e.notes ?? "",
      ]),
    );
  }

  function handleExportExcelWorkbook() {
    downloadExcelWorkbook("kgn-balaji-financial-report.xls", [
      {
        name: "P&L Summary",
        headers: ["Period", "Collected INR", "Expenses INR", "Net Cashflow INR"],
        rows: [
          [
            "Today (IST)",
            Number((dailyPnl.inflow / 100).toFixed(2)),
            Number((dailyPnl.outflow / 100).toFixed(2)),
            Number((dailyPnl.net / 100).toFixed(2)),
          ],
          [
            "Last 7 Days",
            Number((weeklyPnl.inflow / 100).toFixed(2)),
            Number((weeklyPnl.outflow / 100).toFixed(2)),
            Number((weeklyPnl.net / 100).toFixed(2)),
          ],
          [
            "This Month",
            Number((monthlyPnl.inflow / 100).toFixed(2)),
            Number((monthlyPnl.outflow / 100).toFixed(2)),
            Number((monthlyPnl.net / 100).toFixed(2)),
          ],
        ],
      },
      {
        name: "Loans Portfolio",
        headers: [
          "Loan ID",
          "Customer",
          "Status",
          "Cycle",
          "Principal INR",
          "Disbursed INR",
          "Outstanding INR",
        ],
        rows: loans.map((l) => [
          l.id,
          customerMap.get(l.uid)?.name ?? l.uid,
          l.status ?? "active",
          l.frequency ?? "monthly",
          Number((l.principal / 100).toFixed(2)),
          Number(((l.disbursedPaise ?? l.principal) / 100).toFixed(2)),
          Number((loanBalancePaise(l) / 100).toFixed(2)),
        ]),
      },
      {
        name: "Payments Ledger",
        headers: [
          "Loan ID",
          "Customer",
          "EMI #",
          "Amount INR",
          "Penalty INR",
          "Mode",
          "Event",
          "Timestamp IST",
        ],
        rows: history.map(([, ev]) => [
          ev.loan,
          customerMap.get(ev.uid)?.name ?? ev.uid,
          ev.index + 1,
          Number((ev.amount / 100).toFixed(2)),
          Number(((ev.penaltyPaise ?? 0) / 100).toFixed(2)),
          ev.mode ?? "",
          ev.kind,
          formatDateTimeIst(ev.created, "en"),
        ]),
      },
      {
        name: "Expenses",
        headers: ["Date", "Title", "Category", "Amount INR", "Notes"],
        rows: expenses.map((e) => [
          e.date,
          e.title,
          e.category,
          Number((e.amountPaise / 100).toFixed(2)),
          e.notes ?? "",
        ]),
      },
    ]);
  }

  function handlePrintPdfStatement() {
    const popup = window.open("", "_blank", "width=820,height=920");
    if (!popup) return;
    const printedRows = history.slice(0, 100);
    const ledgerRows = printedRows
      .map(([, ev]) => {
        const who = escapeHtml(customerMap.get(ev.uid)?.name ?? ev.uid);
        const emiLabel = escapeHtml(`${tr("EMI", "हप्ता")} ${ev.index + 1}`);
        const amtLabel = escapeHtml(formatInr(ev.amount));
        const penLabel = escapeHtml(formatInr(ev.penaltyPaise ?? 0));
        const modeLabel = escapeHtml(
          ev.mode ? trPaymentMode(ev.mode, lang) : "-",
        );
        const eventLabel = escapeHtml(
          ev.kind === "bounce" ? tr("Returned", "बाऊन्स") : tr("Paid", "जमा"),
        );
        return `<tr><td>${who}</td><td>${emiLabel}</td><td>${amtLabel}</td><td>${penLabel}</td><td>${modeLabel}</td><td>${eventLabel}</td></tr>`;
      })
      .join("");
    const truncationNote =
      history.length > printedRows.length
        ? `<p style="font-size:11px;color:#475569;margin-top:8px;">${escapeHtml(tr(`Showing latest ${printedRows.length} of ${history.length} events (export CSV/Excel for full history).`, `एकूण ${history.length} पैकी नवीनतम ${printedRows.length} नोंदी दाखवल्या आहेत.`))}</p>`
        : "";
    popup.document.write(`<!doctype html>
<html><head><title>${escapeHtml(tr("KGN & Balaji Financial Report", "KGN & Balaji आर्थिक अहवाल"))}</title>
<style>
  body { font-family: "Noto Sans Devanagari", "Segoe UI", sans-serif; padding: 28px; color: #132943; }
  .head { display:flex; align-items:center; gap:14px; border-bottom:2px solid #007967; padding-bottom:12px; }
  img { width:48px; height:48px; border-radius:999px; }
  .grid { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin:18px 0; font-size:13px; }
  .card { border:1px solid #cbd5e1; border-radius:8px; padding:10px; }
  table { width:100%; border-collapse:collapse; margin-top:16px; font-size:12px; }
  th,td { border:1px solid #cbd5e1; padding:7px; text-align:left; }
  th { background:#f1f5f9; }
</style></head><body>
<div class="head"><img src="${escapeHtml(window.location.origin)}/profile-logo.png" alt="Logo"/><div><h2 style="margin:0">${escapeHtml(tr("KGN & Balaji Finance — Financial Report", "KGN & Balaji Finance — आर्थिक अहवाल"))}</h2><small>${escapeHtml(tr("Generated", "तयार तारीख"))} ${escapeHtml(todayIst())}</small></div></div>
<div class="grid">
  <div class="card"><b>${escapeHtml(tr("Total Collected", "एकूण वसुली"))}</b><br/>${escapeHtml(formatInr(collectedPaise))}</div>
  <div class="card"><b>${escapeHtml(tr("Total Disbursed", "एकूण वितरण"))}</b><br/>${escapeHtml(formatInr(totalDisbursedPaise))}</div>
  <div class="card"><b>${escapeHtml(tr("Operational Expenses", "कार्यालयीन खर्च"))}</b><br/>${escapeHtml(formatInr(totalExpensesPaise))}</div>
  <div class="card"><b>${escapeHtml(tr("Today Cashflow", "आजचा रोख प्रवाह"))}</b><br/>${escapeHtml(formatInr(dailyPnl.net))}</div>
  <div class="card"><b>${escapeHtml(tr("7-Day Cashflow", "७ दिवसांचा प्रवाह"))}</b><br/>${escapeHtml(formatInr(weeklyPnl.net))}</div>
  <div class="card"><b>${escapeHtml(tr("Monthly Cashflow", "मासिक प्रवाह"))}</b><br/>${escapeHtml(formatInr(monthlyPnl.net))}</div>
</div>
<table><thead><tr><th>${escapeHtml(tr("Customer", "ग्राहक"))}</th><th>${escapeHtml(tr("EMI", "हप्ता"))}</th><th>${escapeHtml(tr("Amount", "रक्कम"))}</th><th>${escapeHtml(tr("Penalty", "दंड"))}</th><th>${escapeHtml(tr("Mode", "माध्यम"))}</th><th>${escapeHtml(tr("Event", "स्थिती"))}</th></tr></thead><tbody>${ledgerRows}</tbody></table>
${truncationNote}
<script>window.print();</script>
</body></html>`);
    popup.document.close();
  }

  return (
    <div className="space-y-6">
      <div className="@container">
        <div className="grid grid-cols-1 gap-3.5 @min-[480px]:grid-cols-2 @min-[480px]:gap-4 @min-[760px]:grid-cols-3">
          {[
            { label: tr("Today (IST)", "आज (IST)"), data: dailyPnl },
            { label: tr("Last 7 Days", "मागील ७ दिवस"), data: weeklyPnl },
            { label: tr("This Month", "चालू महिना"), data: monthlyPnl },
          ].map(({ label, data }) => (
            <section
              key={label}
              className="flex h-full min-w-0 flex-col justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:text-xs">
                {label} {tr("Cashflow", "रोख प्रवाह")}
              </div>
              <div className="min-w-0">
                <div className="break-words text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
                  {formatInr(data.net)}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-slate-600">
                  <span className="whitespace-nowrap">
                    {tr("Collected:", "वसुली:")} {formatInr(data.inflow)}
                  </span>
                  <span className="whitespace-nowrap">
                    {tr("Expenses:", "खर्च:")} {formatInr(data.outflow)}
                  </span>
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr("Operational Expenses", "कार्यालयीन खर्च")} ·{" "}
              {formatInr(totalExpensesPaise)}
            </h2>
            <p className="text-xs text-slate-500">
              {tr("Available Capital:", "उपलब्ध भांडवल:")}{" "}
              {formatInr(availableCapitalPaise)} ·{" "}
              {tr("Disbursed:", "वितरित:")} {formatInr(totalDisbursedPaise)} ·{" "}
              {tr("Fees Earned:", "मिळालेले शुल्क:")} {formatInr(totalFeesPaise)}
            </p>
          </div>
          <button
            type="button"
            disabled={!expenses.length}
            onClick={handleExportExpensesCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download size={14} />{" "}
            {tr("Export Expenses CSV", "खर्च CSV डाउनलोड")}
          </button>
        </div>

        <form
          className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5"
          onSubmit={async (e) => {
            e.preventDefault();
            const amountPaise = Math.round(Number(amountRupees) * 100);
            const ok = await onAddExpense({
              title,
              category,
              amountPaise,
              date,
              notes,
            });
            if (ok) {
              setTitle("");
              setAmountRupees("");
              setNotes("");
            }
          }}
        >
          <input
            required
            placeholder={tr("Expense title", "खर्चाचे नाव")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {["Operations", "API & SMS", "Salary", "Marketing", "Other"].map(
              (cat) => (
                <option key={cat} value={cat}>
                  {trExpenseCategory(cat, lang)}
                </option>
              ),
            )}
          </select>
          <input
            required
            type="number"
            min="1"
            step=".01"
            placeholder={tr("Amount (₹)", "रक्कम (₹)")}
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Plus size={14} /> {tr("Add", "जोडा")}
            </button>
          </div>
          <input
            placeholder={tr("Notes (optional)", "टीप (ऐच्छिक)")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-5"
          />
        </form>

        {expenses.length === 0 ? (
          <p className="text-sm text-slate-500">
            {tr("No expenses logged yet.", "अद्याप कोणताही खर्च नोंदवलेला नाही.")}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {expenses.map((exp) => (
              <div
                key={exp.id}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {exp.title}
                  </span>{" "}
                  <Badge tone="neutral">
                    {trExpenseCategory(exp.category, lang)}
                  </Badge>
                  <div className="text-xs text-slate-500">
                    {exp.date}
                    {exp.notes ? ` · ${exp.notes}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-rose-700">
                    -{formatInr(exp.amountPaise)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRemoveExpense(exp.id)}
                    aria-label={tr("Delete expense", "खर्च हटवा")}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr("Received Ledger", "वसुली खातेवही")} ·{" "}
              {formatInr(collectedPaise)}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                `${history.length} total ledger events`,
                `एकूण ${history.length} व्यवहार नोंदी`,
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportExcelWorkbook}
              className="inline-flex items-center gap-2 rounded-xl border border-teal-700 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-emerald-100"
            >
              <FileSpreadsheet size={15} />{" "}
              {tr("Export Excel", "Excel डाउनलोड")}
            </button>
            <button
              type="button"
              onClick={handlePrintPdfStatement}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Printer size={15} />{" "}
              {tr("Save PDF Report", "PDF अहवाल जतन करा")}
            </button>
            <button
              type="button"
              disabled={!history.length}
              onClick={handleExportPaymentsCsv}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Download size={15} /> {tr("Export CSV", "CSV डाउनलोड")}
            </button>
          </div>
        </div>

        {!history.length ? (
          <p className="text-sm text-slate-500">
            {tr(
              "No payment activity to display.",
              "दाखवण्यासाठी कोणताही भरणा व्यवहार नाही.",
            )}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.map(([key, ev]) => {
              const status = bounceStatusText(ev, events, clockMs, lang);
              const loan = loans.find((l) => l.id === ev.loan);
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {customerMap.get(ev.uid)?.name ?? ev.uid} ·{" "}
                      {tr("EMI", "हप्ता")} {ev.index + 1} ·{" "}
                      {formatInr(ev.amount)}
                      {ev.penaltyPaise ? (
                        <span className="ml-1.5 text-xs text-rose-700">
                          (+{formatInr(ev.penaltyPaise)}{" "}
                          {tr("fee", "दंड")})
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {ev.kind === "bounce"
                        ? tr("Returned", "बाऊन्स / परत")
                        : tr("Payment", "भरणा")}
                      {ev.mode ? ` · ${trPaymentMode(ev.mode, lang)}` : ""}
                      {ev.reference ? ` · ${ev.reference}` : ""} ·{" "}
                      {formatDateTimeIst(ev.created, lang)}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Badge
                      tone={
                        status.resolved
                          ? "success"
                          : status.expired
                            ? "danger"
                            : "warning"
                      }
                    >
                      {status.label}
                    </Badge>
                    {loan ? (
                      <button
                        type="button"
                        onClick={() => onInspectLoan(loan)}
                        className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-emerald-100"
                      >
                        {tr("View loan", "कर्ज पहा")}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
