import { Lock, MessageCircle, Unlock } from "lucide-react";
import { Badge } from "../../components/Badge";
import type {
  OverdueInstallment,
  UpcomingReminderItem,
} from "../../hooks/useAdminData";
import {
  bounceStatusText,
  formatDateTimeIst,
  formatInr,
  todayIst,
} from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import type { UiLang } from "../../lib/i18nLabels";
import {
  OVERDUE_PENALTY_TEMPLATE_NAME,
  PRE_DUE_TEMPLATE_NAME,
  buildOverdueWhatsAppText,
  buildPreDueWhatsAppText,
  buildWhatsAppSendUrl,
  normalizeWhatsAppDigits,
} from "../../lib/whatsappTemplates";
import type {
  Customer,
  Loan,
  LoanEvent,
  ReminderLog,
  ReminderStage,
} from "../../types/domain";

interface CollectionsPageProps {
  pendingBounces: Array<[string, LoanEvent]>;
  overdueInstallments: OverdueInstallment[];
  upcomingReminders: UpcomingReminderItem[];
  reminderLogs: Record<string, ReminderLog>;
  events: Record<string, LoanEvent>;
  clockMs: number;
  customerMap: Map<string, Customer>;
  loans: Loan[];
  defaultDailyPenaltyPaise: number;
  companyPhone: string;
  busy: boolean;
  onMarkReminderSent: (input: {
    loanId: string;
    uid: string;
    index: number;
    stage: ReminderStage;
    templateName: string;
    recipientPhone: string;
  }) => Promise<boolean>;
  onToggleFreeze: (
    customerId: string,
    options: {
      accountFrozen: boolean;
      freezeReason?: string;
    },
  ) => Promise<boolean>;
  onInspectLoan: (loan: Loan) => void;
}

function reminderDeliveryBadge(
  log: ReminderLog | undefined,
  lang: UiLang,
) {
  const mr = lang === "mr";
  if (!log) {
    return {
      tone: "neutral" as const,
      label: mr ? "आज प्रलंबित" : "Pending today",
    };
  }
  const s = (log.deliveryStatus ?? "").toLowerCase();
  if (s === "read") {
    return {
      tone: "success" as const,
      label: mr ? "व्हॉट्सअॅप वाचले" : "WhatsApp Read",
    };
  }
  if (s === "delivered") {
    return { tone: "success" as const, label: mr ? "पोहोचले" : "Delivered" };
  }
  if (s === "failed") {
    return {
      tone: "danger" as const,
      label: mr ? "संदेश अयशस्वी" : "Delivery Failed",
    };
  }
  if (s === "sandbox_sent") {
    return {
      tone: "success" as const,
      label: mr ? "सँडबॉक्स पाठवले" : "Sandbox Sent",
    };
  }
  if (s === "fcm_only") {
    return {
      tone: "warning" as const,
      label: mr ? "अॅप सूचना पाठवली" : "App Push Sent",
    };
  }
  return { tone: "success" as const, label: mr ? "आज पाठवले" : "Sent today" };
}

export function CollectionsPage({
  pendingBounces,
  overdueInstallments,
  upcomingReminders,
  reminderLogs,
  events,
  clockMs,
  customerMap,
  loans,
  defaultDailyPenaltyPaise,
  companyPhone,
  busy,
  onMarkReminderSent,
  onToggleFreeze,
  onInspectLoan,
}: CollectionsPageProps) {
  const { lang, tr } = useI18n();
  const totalAccruedPenalty = overdueInstallments.reduce(
    (sum, item) => sum + item.penaltyPaise,
    0,
  );
  const today = todayIst();

  async function triggerWhatsAppReminder(input: {
    loanId: string;
    uid: string;
    index: number;
    stage: ReminderStage;
    templateName: string;
    phone: string;
    messageText: string;
  }) {
    const url = buildWhatsAppSendUrl(input.phone, input.messageText);
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
    await onMarkReminderSent({
      loanId: input.loanId,
      uid: input.uid,
      index: input.index,
      stage: input.stage,
      templateName: input.templateName,
      recipientPhone: normalizeWhatsAppDigits(input.phone) || input.phone,
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(
                "WhatsApp EMI Reminders (2 Days Before · Daily Once)",
                "व्हॉट्सअॅप हप्ता स्मरणपत्र (२ दिवस आधी · दररोज १ वेळा)",
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                `Due within 2 days (${upcomingReminders.length} pending EMIs) · Click Send on WhatsApp to open borrower chat and log today's reminder.`,
                `पुढील २ दिवसांत येणारे हप्ते (${upcomingReminders.length} प्रलंबित हप्ते) · व्हॉट्सअॅपवर पाठवण्यासाठी बटण दाबून आजची नोंद करा.`,
              )}
            </p>
          </div>
          <Badge tone={upcomingReminders.length > 0 ? "warning" : "success"}>
            {upcomingReminders.length} {tr("upcoming", "आगामी")}
          </Badge>
        </div>

        {upcomingReminders.length === 0 ? (
          <p className="text-sm text-slate-500">
            {tr(
              "No unpaid EMIs due within the next 2 days.",
              "पुढील २ दिवसांत कोणताही थकीत हप्ता देय नाही.",
            )}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {upcomingReminders.map((item) => {
              const customer = customerMap.get(item.loan.uid);
              const name = customer?.name ?? item.loan.uid;
              const phone = customer?.phone ?? "";
              const logKey = `${item.loan.id}_${item.index}_pre_due_${today}`;
              const delivery = reminderDeliveryBadge(reminderLogs[logKey], lang);
              const timingBadge =
                item.daysUntilDue === 0
                  ? tr("Due Today", "आज देय")
                  : item.daysUntilDue === 1
                    ? tr("Tomorrow (D-1)", "उद्या (१ दिवस बाकी)")
                    : tr("In 2 Days (D-2)", "२ दिवसांत देय");
              const messageText = buildPreDueWhatsAppText({
                borrowerName: name,
                emiIndex: item.index,
                totalEmis: item.loan.rows.length,
                dueDateIso: item.date,
                daysUntilDue: item.daysUntilDue,
                installmentPaise: item.amount,
                supportPhone: companyPhone,
              });

              return (
                <div
                  key={`${item.loan.id}-${item.index}-pre`}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {name} · {tr("EMI", "हप्ता")} {item.index + 1}/
                      {item.loan.rows.length} · {formatInr(item.amount)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {tr("Due", "देय तारीख")} {item.date} ·{" "}
                      {phone || tr("No phone", "फोन नाही")}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={item.daysUntilDue === 0 ? "warning" : "neutral"}>
                      {timingBadge}
                    </Badge>
                    <Badge tone={delivery.tone}>{delivery.label}</Badge>
                    {phone ? (
                      <button
                        type="button"
                        onClick={() =>
                          void triggerWhatsAppReminder({
                            loanId: item.loan.id,
                            uid: item.loan.uid,
                            index: item.index,
                            stage: "pre_due",
                            templateName: PRE_DUE_TEMPLATE_NAME,
                            phone,
                            messageText,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {tr("WhatsApp Reminder", "व्हॉट्सअॅप स्मरणपत्र")}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onInspectLoan(item.loan)}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      {tr("View loan", "कर्ज पहा")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(
                "Returned payments (Bounce grace active)",
                "परत आलेले हप्ते (बाऊन्स सवलत सुरू)",
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                `${pendingBounces.length} open bounce ${pendingBounces.length === 1 ? "case" : "cases"}`,
                `${pendingBounces.length} प्रलंबित बाऊन्स प्रकरणे`,
              )}
            </p>
          </div>
          <Badge tone={pendingBounces.length > 0 ? "warning" : "success"}>
            {pendingBounces.length} {tr("open", "प्रलंबित")}
          </Badge>
        </div>

        {pendingBounces.length === 0 ? (
          <p className="text-sm text-slate-500">
            {tr(
              "No unresolved bounced payments.",
              "कोणतेही प्रलंबित बाऊन्स व्यवहार नाहीत.",
            )}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingBounces.map(([key, ev]) => {
              const info = bounceStatusText(ev, events, clockMs, lang);
              const loan = loans.find((l) => l.id === ev.loan);
              const customer = customerMap.get(ev.uid);
              const isFrozen = Boolean(customer?.accountFrozen);
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {customer?.name ?? ev.uid} ·{" "}
                      {tr("EMI", "हप्ता")} {ev.index + 1} · {formatInr(ev.amount)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {tr("Returned", "बाऊन्स")} ·{" "}
                      {formatDateTimeIst(ev.created, lang)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={info.expired ? "danger" : "warning"}>
                      {info.label}
                    </Badge>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onToggleFreeze(ev.uid, {
                          accountFrozen: !isFrozen,
                          freezeReason: isFrozen
                            ? ""
                            : `EMI #${ev.index + 1} bounced (${formatInr(ev.amount)})`,
                        })
                      }
                      className={
                        isFrozen
                          ? "inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                          : "inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                      }
                    >
                      {isFrozen ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          {tr("Unfreeze", "अनफ्रीझ")}
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          {tr("Freeze Mobile", "मोबाइल फ्रीझ")}
                        </>
                      )}
                    </button>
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

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr("Overdue EMIs & Late Penalties", "थकीत हप्ते व विलंब शुल्क")}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                "1-day retry grace followed by daily penalty · Total accrued:",
                "१ दिवसाच्या सवलतीनंतर दररोज विलंब शुल्क · एकूण दंड:",
              )}{" "}
              <strong>{formatInr(totalAccruedPenalty)}</strong>
            </p>
          </div>
          <Badge tone={overdueInstallments.length > 0 ? "danger" : "success"}>
            {overdueInstallments.length} {tr("past due", "थकीत")}
          </Badge>
        </div>

        {overdueInstallments.length === 0 ? (
          <p className="text-sm text-slate-500">
            {tr("No overdue EMIs today.", "आज कोणतेही थकीत हप्ते नाहीत.")}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {overdueInstallments.map((item) => {
              const customer = customerMap.get(item.loan.uid);
              const name = customer?.name ?? item.loan.uid;
              const phone = customer?.phone ?? "";
              const logKey = `${item.loan.id}_${item.index}_overdue_penalty_${today}`;
              const delivery = reminderDeliveryBadge(reminderLogs[logKey], lang);
              const dailyPenaltyPaise =
                item.loan.dailyPenaltyPaise ?? defaultDailyPenaltyPaise;
              const overdueText = buildOverdueWhatsAppText({
                borrowerName: name,
                emiIndex: item.index,
                totalEmis: item.loan.rows.length,
                dueDateIso: item.date,
                installmentPaise: item.amount,
                penaltyPaise: item.penaltyPaise,
                dailyPenaltyPaise,
                penaltyDays: item.penaltyDays,
                supportPhone: companyPhone,
              });

              return (
                <div
                  key={`${item.loan.id}-${item.index}`}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {name} · {tr("EMI", "हप्ता")} {item.index + 1} ·{" "}
                      {formatInr(item.amount)}
                      {item.penaltyPaise > 0 ? (
                        <span className="ml-2 text-xs font-bold text-rose-700">
                          + {formatInr(item.penaltyPaise)}{" "}
                          {tr("penalty", "दंड")} ({item.penaltyDays}
                          {tr("d", " दिवस")})
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {tr("Due", "देय तारीख")} {item.date} · {phone || "—"}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={item.inGrace ? "warning" : "danger"}>
                      {item.inGrace
                        ? tr("24h Grace (Pay Today)", "२४ तास सवलत (आज भरा)")
                        : tr(
                            `Late ${item.penaltyDays}d`,
                            `${item.penaltyDays} दिवस उशीर`,
                          )}
                    </Badge>
                    <Badge tone={delivery.tone}>{delivery.label}</Badge>
                    {phone ? (
                      <button
                        type="button"
                        onClick={() =>
                          void triggerWhatsAppReminder({
                            loanId: item.loan.id,
                            uid: item.loan.uid,
                            index: item.index,
                            stage: "overdue_penalty",
                            templateName: OVERDUE_PENALTY_TEMPLATE_NAME,
                            phone,
                            messageText: overdueText,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {tr("Penalty WhatsApp", "दंड व्हॉट्सअॅप सूचना")}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const isOverdueFrozen = Boolean(
                          customer?.accountFrozen ||
                            customer?.autoPayStatus === "cancelled",
                        );
                        void onToggleFreeze(item.loan.uid, {
                          accountFrozen: !isOverdueFrozen,
                          freezeReason: isOverdueFrozen
                            ? ""
                            : `EMI #${item.index + 1} overdue (${item.penaltyDays}d late)`,
                        });
                      }}
                      className={
                        customer?.accountFrozen ||
                        customer?.autoPayStatus === "cancelled"
                          ? "inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                          : "inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      }
                    >
                      {customer?.accountFrozen ||
                      customer?.autoPayStatus === "cancelled" ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          {tr("Unfreeze", "अनफ्रीझ")}
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          {tr("Freeze Mobile", "मोबाइल फ्रीझ")}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectLoan(item.loan)}
                      className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-emerald-100"
                    >
                      {tr("Cash Override / Pay", "रोख भरणा / पावती")}
                    </button>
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
