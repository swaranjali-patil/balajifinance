import {
  AlertTriangle,
  CalendarDays,
  IndianRupee,
  Landmark,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Badge } from "../../components/Badge";
import { StatCard } from "../../components/StatCard";
import { formatDateTimeIst, formatInr } from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import { trPaymentMode } from "../../lib/i18nLabels";
import type { Customer, LoanEvent, NavRoute } from "../../types/domain";

interface OverviewPageProps {
  customerCount: number;
  activeLoansCount: number;
  totalLoansCount: number;
  outstandingPaise: number;
  collectedPaise: number;
  capitalPoolPaise: number;
  availableCapitalPaise: number;
  totalDisbursedPaise: number;
  totalExpensesPaise: number;
  netProfitPaise: number;
  overdueCount: number;
  openBouncesCount: number;
  pendingKycCount: number;
  recentEvents: Array<[string, LoanEvent]>;
  customerMap: Map<string, Customer>;
  onNavigate: (route: NavRoute) => void;
}

function CardHintParts({ parts }: { parts: string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {parts.map((part) => (
        <span key={part} className="whitespace-nowrap">
          {part}
        </span>
      ))}
    </span>
  );
}

export function OverviewPage({
  customerCount,
  activeLoansCount,
  totalLoansCount,
  outstandingPaise,
  collectedPaise,
  capitalPoolPaise,
  availableCapitalPaise,
  totalDisbursedPaise,
  totalExpensesPaise,
  netProfitPaise,
  overdueCount,
  openBouncesCount,
  pendingKycCount,
  recentEvents,
  customerMap,
  onNavigate,
}: OverviewPageProps) {
  const { lang, tr } = useI18n();
  return (
    <div className="animate-fade-up space-y-6">
      <div className="@container">
        <div className="grid grid-cols-1 gap-3.5 @min-[480px]:grid-cols-2 @min-[480px]:gap-4 @min-[900px]:grid-cols-4">
          <StatCard
            featured
            label={tr("Total Outstanding", "एकूण थकीत रक्कम")}
            value={formatInr(outstandingPaise)}
            hint={tr(
              `${activeLoansCount} active of ${totalLoansCount} loans`,
              `एकूण ${totalLoansCount} पैकी ${activeLoansCount} सक्रिय कर्जे`,
            )}
            icon={Wallet}
            onClick={() => onNavigate("loans")}
          />
          <StatCard
            label={tr("Available Capital", "उपलब्ध भांडवल")}
            value={formatInr(availableCapitalPaise)}
            hint={
              <CardHintParts
                parts={[
                  tr(
                    `Pool ${formatInr(capitalPoolPaise)}`,
                    `भांडवल ${formatInr(capitalPoolPaise)}`,
                  ),
                  tr(
                    `Disbursed ${formatInr(totalDisbursedPaise)}`,
                    `वितरित ${formatInr(totalDisbursedPaise)}`,
                  ),
                ]}
              />
            }
            icon={Landmark}
            onClick={() => onNavigate("reports")}
          />
          <StatCard
            label={tr("Total Collected", "एकूण वसुली")}
            value={formatInr(collectedPaise)}
            hint={tr(
              `Expenses ${formatInr(totalExpensesPaise)}`,
              `खर्च ${formatInr(totalExpensesPaise)}`,
            )}
            icon={IndianRupee}
            onClick={() => onNavigate("collections")}
          />
          <StatCard
            label={tr("Net Position (P&L)", "निव्वळ नफा / तोटा")}
            value={formatInr(netProfitPaise)}
            hint={
              <CardHintParts
                parts={[
                  tr(`${customerCount} customers`, `${customerCount} ग्राहक`),
                  tr(`${overdueCount} overdue`, `${overdueCount} थकीत`),
                ]}
              />
            }
            icon={TrendingUp}
            onClick={() => onNavigate("reports")}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {tr("Recent Payment Activity", "अलीकडील हप्ता वसुली व नोंदी")}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("reports")}
              className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-emerald-100"
            >
              {tr("P&L & Ledger", "नफा-तोटा व खातेवही")}
            </button>
          </div>
          {recentEvents.length === 0 ? (
            <p className="text-sm text-slate-500">
              {tr(
                "No payment or bounce events recorded yet.",
                "अद्याप कोणतेही भरणा किंवा बाऊन्स व्यवहार नोंदवलेले नाहीत.",
              )}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentEvents.slice(0, 6).map(([key, ev]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {customerMap.get(ev.uid)?.name ?? ev.uid} ·{" "}
                      {tr("EMI", "हप्ता")} {ev.index + 1}
                    </div>
                    <div className="text-xs text-slate-500">
                      {ev.mode ? `${trPaymentMode(ev.mode, lang)} · ` : ""}
                      {formatDateTimeIst(ev.created, lang)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-slate-900">
                      {formatInr(ev.amount + (ev.penaltyPaise ?? 0))}
                    </span>
                    <Badge tone={ev.kind === "paid" ? "success" : "warning"}>
                      {ev.kind === "paid"
                        ? tr("Paid", "जमा")
                        : tr("Returned", "बाऊन्स / परत")}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-slate-900">
            {tr("Action Queue", "तातडीची कामे")}
          </h2>
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => onNavigate("customers")}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3.5 text-left transition hover:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <ShieldAlert size={18} className="text-indigo-600" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {tr("KYC Verification", "KYC पडताळणी")}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tr("Pending customer reviews", "प्रलंबित ग्राहक तपासणी")}
                  </div>
                </div>
              </div>
              <Badge tone={pendingKycCount > 0 ? "warning" : "success"}>
                {pendingKycCount}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("collections")}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3.5 text-left transition hover:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <AlertTriangle size={18} className="text-amber-600" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {tr("Collections & Penalties", "वसुली व विलंब शुल्क")}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tr(
                      `${openBouncesCount} bounces · ${overdueCount} past due`,
                      `${openBouncesCount} बाऊन्स · ${overdueCount} थकीत`,
                    )}
                  </div>
                </div>
              </div>
              <Badge
                tone={
                  openBouncesCount + overdueCount > 0 ? "warning" : "success"
                }
              >
                {openBouncesCount + overdueCount}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("loans")}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3.5 text-left transition hover:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <CalendarDays size={18} className="text-emerald-700" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {tr("Borrowers & Loans", "कर्जदार व कर्जे")}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tr(
                      `${customerCount} borrowers · ${totalLoansCount} loans`,
                      `${customerCount} कर्जदार · ${totalLoansCount} कर्जे`,
                    )}
                  </div>
                </div>
              </div>
              <Users size={16} className="text-slate-400" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
