import { useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { Badge } from "../../components/Badge";
import { formatInr, loanBalancePaise, todayIst } from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import { trFrequency, trLoanStatus } from "../../lib/i18nLabels";
import type { Customer, Loan } from "../../types/domain";

interface LoansPageProps {
  customers: Customer[];
  customerMap: Map<string, Customer>;
  loans: Loan[];
  onInspectLoan: (loan: Loan) => void;
}

type LoanFilter = "all" | "pending_approval" | "active" | "overdue" | "settled";

export function LoansPage({
  customers,
  customerMap,
  loans,
  onInspectLoan,
}: LoansPageProps) {
  const { lang, tr } = useI18n();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LoanFilter>("all");
  const today = todayIst();

  const filterLabels: Record<LoanFilter, string> = {
    all: tr("All", "सर्व"),
    pending_approval: tr("Pending Approval", "मंजुरी प्रलंबित"),
    active: tr("Active", "सक्रिय"),
    overdue: tr("Overdue", "थकीत"),
    settled: tr("Settled", "पूर्ण झालेली"),
  };

  const filtered = loans.filter((loan) => {
    const person = customerMap.get(loan.uid);
    const matchesSearch = `${person?.name ?? ""} ${person?.phone ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase());
    if (!matchesSearch) return false;

    const balance = loanBalancePaise(loan);
    const nextUnpaid = loan.rows.find((r) => !r.paid);
    const isOverdue = Boolean(nextUnpaid && nextUnpaid.date < today);

    if (filter === "pending_approval") {
      return loan.status === "pending_approval" || loan.status === "approved";
    }
    if (filter === "active") {
      return (
        balance > 0 &&
        loan.status !== "pending_approval" &&
        loan.status !== "approved" &&
        loan.status !== "closed"
      );
    }
    if (filter === "overdue") {
      return (
        isOverdue &&
        loan.status !== "pending_approval" &&
        loan.status !== "approved" &&
        loan.status !== "closed"
      );
    }
    if (filter === "settled") return balance === 0 || loan.status === "closed";
    return true;
  });

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            {tr("Loan register", "कर्ज नोंदणी तक्ता")}
          </h2>
          <div className="flex flex-wrap rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            {(
              [
                "all",
                "pending_approval",
                "active",
                "overdue",
                "settled",
              ] as LoanFilter[]
            ).map(
              (item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    filter === item
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {filterLabels[item]}
                </button>
              ),
            )}
          </div>
        </div>

        <label className="relative flex items-center">
          <Search size={16} className="absolute left-3 text-slate-400" />
          <input
            type="search"
            placeholder={tr("Search name or phone", "नाव किंवा फोन शोधा")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-64 rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </label>
      </div>

      {!customers.length ? (
        <p className="text-sm text-slate-500">
          {tr(
            "Customers appear here after walk-in onboarding or mobile registration.",
            "ग्राहक नोंदणी केल्यानंतर येथे दिसतील.",
          )}
        </p>
      ) : !loans.length ? (
        <p className="text-sm text-slate-500">
          {tr(
            "Create a loan to see the repayment schedule.",
            "हप्ता वेळापत्रक पाहण्यासाठी नवीन कर्ज तयार करा.",
          )}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <th className="px-3 py-3 font-semibold">{tr("Customer", "ग्राहक")}</th>
                <th className="px-3 py-3 font-semibold">{tr("Status", "स्थिती")}</th>
                <th className="px-3 py-3 font-semibold">{tr("Cycle", "हप्ता चक्र")}</th>
                <th className="px-3 py-3 font-semibold">{tr("Disbursed", "वितरित रक्कम")}</th>
                <th className="px-3 py-3 font-semibold">{tr("Outstanding", "थकीत रक्कम")}</th>
                <th className="px-3 py-3 font-semibold">{tr("Next EMI", "पुढील हप्ता")}</th>
                <th className="px-3 py-3 font-semibold">{tr("Schedule", "वेळापत्रक")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((loan) => {
                const person = customerMap.get(loan.uid);
                const nextDate = loan.rows.find((r) => !r.paid)?.date;
                const isLate = Boolean(nextDate && nextDate < today);
                return (
                  <tr key={loan.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3.5 font-semibold text-slate-900">
                      <div>{person?.name ?? loan.uid}</div>
                      <div className="text-xs font-normal text-slate-500">
                        {person?.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge
                        tone={
                          !nextDate
                            ? "success"
                            : loan.status === "pending_approval"
                              ? "warning"
                              : loan.status === "approved"
                                ? "info"
                                : "neutral"
                        }
                      >
                        {!nextDate
                          ? trLoanStatus("closed", lang)
                          : trLoanStatus(loan.status ?? "active", lang)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3.5 text-slate-600">
                      {trFrequency(loan.frequency ?? "monthly", lang)} (
                      {loan.rows.length})
                    </td>
                    <td className="px-3 py-3.5 text-slate-700">
                      {formatInr(loan.disbursedPaise ?? loan.principal)}
                    </td>
                    <td className="px-3 py-3.5 font-medium text-slate-900">
                      {formatInr(loanBalancePaise(loan))}
                    </td>
                    <td className="px-3 py-3.5">
                      {!nextDate ? (
                        <Badge tone="success">{tr("Settled", "पूर्ण")}</Badge>
                      ) : isLate ? (
                        <Badge tone="warning">
                          {nextDate} · {tr("Overdue", "थकीत")}
                        </Badge>
                      ) : (
                        <Badge tone="info">{nextDate}</Badge>
                      )}
                    </td>
                    <td className="px-3 py-3.5">
                      <button
                        type="button"
                        onClick={() => onInspectLoan(loan)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-emerald-100"
                      >
                        {tr("View", "पहा")} <ArrowUpRight size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
