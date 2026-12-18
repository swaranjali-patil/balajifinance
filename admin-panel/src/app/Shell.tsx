import type { ReactNode } from "react";
import {
  ChartColumn,
  Languages,
  LayoutDashboard,
  ListChecks,
  Lock,
  LogOut,
  Plus,
  Settings,
  ShieldAlert,
  Smartphone,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { formatInr } from "../lib/formatters";
import { useI18n } from "../lib/i18n";
import { trRole } from "../lib/i18nLabels";
import type {
  Customer,
  NavRoute,
  PendingFreezeApproval,
  StaffRole,
} from "../types/domain";

interface NavItem {
  id: NavRoute;
  label: string;
  mrLabel: string;
  icon: LucideIcon;
  badge?: number;
}

interface ShellProps {
  route: NavRoute;
  currentRole: StaffRole;
  canCreateLoan: boolean;
  collectionsBadge: number;
  error: string;
  pendingFreezeApprovals: PendingFreezeApproval[];
  customerMap: Map<string, Customer>;
  freezeBusy: boolean;
  onDecideFreeze: (input: {
    id: string;
    loanId: string;
    uid: string;
    index: number;
    amountPaise: number;
    approve: boolean;
    reason?: string;
  }) => Promise<boolean>;
  onNavigate: (route: NavRoute) => void;
  onNewLoan: () => void;
  onLeave: () => void;
  children: ReactNode;
}

export function Shell({
  route,
  currentRole,
  canCreateLoan,
  collectionsBadge,
  error,
  pendingFreezeApprovals,
  customerMap,
  freezeBusy,
  onDecideFreeze,
  onNavigate,
  onNewLoan,
  onLeave,
  children,
}: ShellProps) {
  const { lang, toggleLang, tr } = useI18n();
  const navItems: NavItem[] = [
    { id: "overview", label: "Overview", mrLabel: "डॅशबोर्ड", icon: LayoutDashboard },
    { id: "customers", label: "Customers", mrLabel: "ग्राहक", icon: Users },
    { id: "loans", label: "Loans", mrLabel: "कर्जे", icon: Wallet },
    {
      id: "collections",
      label: "Collections",
      mrLabel: "वसुली",
      icon: ListChecks,
      badge: collectionsBadge,
    },
    { id: "monitoring", label: "Monitoring", mrLabel: "मोबाइल स्थिती", icon: Smartphone },
    { id: "reports", label: "Reports", mrLabel: "अहवाल", icon: ChartColumn },
    { id: "settings", label: "Settings", mrLabel: "सेटिंग्ज", icon: Settings },
  ];

  const navHighlight = route === "customer-new" ? "customers" : route;
  const activeItem =
    navItems.find((item) => item.id === navHighlight) ?? navItems[0];
  const activeTitle =
    route === "customer-new"
      ? tr("New Customer Registration", "नवीन ग्राहक नोंदणी")
      : lang === "mr"
        ? activeItem.mrLabel
        : activeItem.label;
  const roleTitle = trRole(currentRole, lang);

  return (
    <div className="min-h-screen md:grid md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="flex flex-col border-r border-white/10 bg-gradient-to-b from-[#0b1f38] via-[#091c31] to-[#05121f] px-4 py-6 text-white shadow-xl md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        <div className="mb-6 px-2">
          <BrandLogo />
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {tr("NBFC Executive Desk", "कार्यकारी नियंत्रण कक्ष")}
          </div>
        </div>

        <nav className="flex flex-wrap gap-1.5 md:flex-col">
          {navItems.map(({ id, label, mrLabel, icon: Icon, badge }) => {
            const active = id === navHighlight;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-150 ${
                  active
                    ? "border border-emerald-400/30 bg-gradient-to-r from-emerald-500/25 to-teal-500/10 text-white shadow-sm"
                    : "border border-transparent text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={17} />
                  {lang === "mr" ? mrLabel : label}
                </span>
                {badge && badge > 0 ? (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onLeave}
          className="mt-6 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white md:mt-auto"
        >
          <LogOut size={17} />
          {tr("Sign out", "बाहेर पडा")}
        </button>
      </aside>

      <main className="min-w-0 p-4 sm:p-6 xl:p-8">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/70 bg-white/85 px-5 py-4 shadow-xs backdrop-blur-md">
          <div>
            <div className="text-[11px] font-bold tracking-[0.18em] text-teal-700 uppercase">
              {tr("LENDING", "कर्ज व्यवस्थापन")} / {roleTitle}
            </div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Languages size={15} />
              {lang === "mr" ? "English" : "मराठी"}
            </button>
            <button
              type="button"
              disabled={!canCreateLoan}
              onClick={onNewLoan}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-900/20 transition hover:from-emerald-800 hover:to-teal-800 disabled:opacity-50"
            >
              <Plus size={17} /> {tr("New loan", "नवीन कर्ज")}
            </button>
          </div>
        </header>

        {pendingFreezeApprovals.length > 0 ? (
          <div
            role="status"
            className="mb-5 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-900">
                <ShieldAlert className="h-5 w-5 text-rose-600" />
                <div>
                  <div className="text-sm font-bold">
                    {tr(
                      `EMI Bounce / Overdue Freeze Permission (${pendingFreezeApprovals.length})`,
                      `हप्ता बाऊन्स / थकीत — मोबाइल फ्रीझ परवानगी (${pendingFreezeApprovals.length})`,
                    )}
                  </div>
                  <p className="text-xs text-rose-700">
                    {tr(
                      "Approve to lock the borrower's mobile access immediately, or keep active.",
                      "संबंधित ग्राहकाचा मोबाइल लगेच फ्रीझ करण्यासाठी मंजुरी द्या किंवा सुरू ठेवा.",
                    )}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-3 space-y-2">
              {pendingFreezeApprovals.map((item) => {
                const customer = customerMap.get(item.uid);
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200/80 bg-white px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">
                        {customer?.name ?? item.uid}{" "}
                        {customer?.phone ? `(${customer.phone})` : ""} ·{" "}
                        {tr("EMI", "हप्ता")} #{item.index + 1} ·{" "}
                        {formatInr(item.amountPaise)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.reason}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={freezeBusy}
                        onClick={() =>
                          void onDecideFreeze({
                            id: item.id,
                            loanId: item.loanId,
                            uid: item.uid,
                            index: item.index,
                            amountPaise: item.amountPaise,
                            approve: true,
                            reason: item.reason,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        {tr("Approve & Freeze Mobile", "मंजूर करा व फ्रीझ करा")}
                      </button>
                      <button
                        type="button"
                        disabled={freezeBusy}
                        onClick={() =>
                          void onDecideFreeze({
                            id: item.id,
                            loanId: item.loanId,
                            uid: item.uid,
                            index: item.index,
                            amountPaise: item.amountPaise,
                            approve: false,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        <X className="h-3.5 w-3.5" />
                        {tr("Keep Active", "सुरू ठेवा")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
          >
            {error}
          </div>
        ) : null}

        {children}
      </main>
    </div>
  );
}
