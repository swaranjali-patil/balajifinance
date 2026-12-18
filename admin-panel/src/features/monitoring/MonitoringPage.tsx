import { MapPin, Smartphone, Users } from "lucide-react";
import { Badge } from "../../components/Badge";
import { formatDateTimeIst } from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import { trInstallStatus } from "../../lib/i18nLabels";
import type { Customer, TelemetryRecord } from "../../types/domain";

export function MonitoringPage({
  customerMap,
  records,
}: {
  customerMap: Map<string, Customer>;
  records: TelemetryRecord[];
}) {
  const { lang, tr } = useI18n();
  return (
    <section className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
            <Smartphone size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(
                "Application Monitoring & Freeze Status",
                "मोबाइल अॅप व फ्रीझ स्थिती",
              )}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {tr(
                "Consented borrower app heartbeat, location, contacts sync, and freeze state.",
                "ग्राहकाच्या संमतीनुसार अॅप स्थिती, लोकेशन, संपर्क सिंक व फ्रीझ स्थिती.",
              )}
            </p>
          </div>
        </div>
        <Badge tone="info">
          {records.length} {tr("tracked", "नोंदी")}
        </Badge>
      </div>

      {records.length === 0 ? (
        <p className="text-sm text-slate-500">
          {tr(
            "Consented app heartbeats, GPS location, and reference contacts checks appear here once borrowers sign in on Android.",
            "कर्जदार अँड्रॉइड अॅपवर लॉगिन केल्यानंतर अॅप स्थिती, GPS लोकेशन व संपर्क पडताळणी येथे दिसेल.",
          )}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <th className="px-3 py-3 font-semibold">
                  {tr("Borrower", "कर्जदार")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("App / Freeze", "अॅप / फ्रीझ स्थिती")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Location", "लोकेशन")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Contacts", "संपर्क यादी")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Last Active", "शेवटचे सक्रिय")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((rec) => {
                const customer = customerMap.get(rec.uid);
                return (
                  <tr key={rec.uid}>
                    <td className="px-3 py-3 font-semibold text-slate-900">
                      <div>{customer?.name ?? rec.uid}</div>
                      <div className="text-xs font-normal text-slate-500">
                        {customer?.registrationId ?? rec.uid}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge
                          tone={
                            rec.installStatus === "uninstalled_or_revoked"
                              ? "danger"
                              : "success"
                          }
                        >
                          {trInstallStatus(rec.installStatus, lang)}
                        </Badge>
                        {customer?.accountFrozen ? (
                          <Badge tone="danger">
                            {tr("Frozen", "बंद (फ्रीझ)")}
                          </Badge>
                        ) : null}
                        {customer?.autoPayStatus === "cancelled" ? (
                          <Badge tone="danger">
                            {tr("AutoPay Cancelled", "ऑटोपे रद्द")}
                          </Badge>
                        ) : null}
                        <Badge tone={rec.deviceOwnerActive ? "info" : "neutral"}>
                          {rec.deviceOwnerActive
                            ? tr("MDM Full Phone Lock", "MDM पूर्ण फोन लॉक")
                            : tr("App Lock Only", "फक्त अॅप लॉक")}
                        </Badge>
                        {rec.deviceAdminActive ? (
                          <Badge tone="success">
                            {tr("Lock Shield Approved", "लॉक सुरक्षा मंजूर")}
                          </Badge>
                        ) : null}
                        <Badge
                          tone={rec.backgroundLocationGranted ? "success" : "warning"}
                        >
                          {rec.backgroundLocationGranted
                            ? tr("GPS Always On", "GPS नेहमी सुरू")
                            : tr("App-Use GPS Only", "फक्त अॅप वापरताना GPS")}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {typeof rec.latitude === "number" &&
                      typeof rec.longitude === "number" ? (
                        <a
                          href={`https://maps.google.com/?q=${rec.latitude},${rec.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                        >
                          <MapPin size={13} />
                          {rec.latitude.toFixed(4)}, {rec.longitude.toFixed(4)}
                        </a>
                      ) : (
                        <span>
                          {rec.locationConsent
                            ? tr("Granted", "परवानगी दिली")
                            : tr("Not granted", "परवानगी नाही")}
                        </span>
                      )}
                      {rec.backgroundPingAt ? (
                        <div className="mt-0.5 text-[11px] font-medium text-emerald-700">
                          {tr("Bg ping:", "बॅकग्राउंड पिंग:")}{" "}
                          {formatDateTimeIst(rec.backgroundPingAt, lang)}
                        </div>
                      ) : rec.backgroundLocationGranted ? (
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {tr("Always-On GPS active", "नेहमी सुरू GPS सक्रिय")}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users size={13} />
                        {rec.contactsConsent
                          ? `${rec.contactCount ?? rec.contactPhones?.length ?? 0} ${tr("synced", "सिंक केले")}`
                          : tr("Not granted", "परवानगी नाही")}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {formatDateTimeIst(rec.lastActiveAt, lang)}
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
