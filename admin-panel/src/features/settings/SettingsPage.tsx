import { useState } from "react";
import { Plus, ShieldCheck, X } from "lucide-react";
import { Badge } from "../../components/Badge";
import { useI18n } from "../../lib/i18n";
import { trRole } from "../../lib/i18nLabels";
import { IntegrationsVaultSection } from "./IntegrationsVaultSection";
import type {
  CollectionSettings,
  CompanySettings,
  IntegrationMode,
  IntegrationProvider,
  IntegrationsSettings,
  StaffMember,
  StaffRole,
} from "../../types/domain";

interface SettingsPageProps {
  currentUserId?: string;
  currentRole: StaffRole;
  collectionSettings: CollectionSettings;
  riskZones: string[];
  companySettings: CompanySettings;
  staffMembers: StaffMember[];
  integrations: IntegrationsSettings;
  busy: boolean;
  onSaveCollectionSettings: (next: CollectionSettings) => Promise<boolean>;
  onSaveRiskZones: (areas: string[]) => Promise<boolean>;
  onSaveCompanySettings: (next: CompanySettings) => Promise<boolean>;
  onUpdateStaffAccess: (
    memberId: string,
    role: StaffRole,
    active: boolean,
  ) => Promise<boolean>;
  onProvisionStaffMember: (input: {
    name: string;
    email: string;
    password: string;
    role: StaffRole;
  }) => Promise<boolean>;
  onSaveApiIntegration: (input: {
    provider: IntegrationProvider;
    mode: IntegrationMode;
    fields: Record<string, string>;
    clear?: boolean;
  }) => Promise<boolean>;
}

export function SettingsPage({
  currentUserId,
  currentRole,
  collectionSettings,
  riskZones,
  companySettings,
  staffMembers,
  integrations,
  busy,
  onSaveCollectionSettings,
  onSaveRiskZones,
  onSaveCompanySettings,
  onUpdateStaffAccess,
  onProvisionStaffMember,
  onSaveApiIntegration,
}: SettingsPageProps) {
  const { lang, tr } = useI18n();
  const [savedFlag, setSavedFlag] = useState<string>("");
  const [newZone, setNewZone] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<StaffRole>("manager");

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(
                "Lending, Grace & Capital Settings",
                "कर्ज नियम, सवलत व भांडवल सेटिंग्ज",
              )}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {tr(
                "Defaults applied to new loans and capital balance tracking.",
                "नवीन कर्जांवर लागू होणारे नियम व उपलब्ध भांडवलाची नोंद.",
              )}
            </p>
          </div>
          {savedFlag === "collections" ? (
            <Badge tone="success">{tr("Saved", "जतन केले")}</Badge>
          ) : null}
        </div>

        <form
          key={JSON.stringify(collectionSettings)}
          className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ok = await onSaveCollectionSettings({
              hours: Number(f.get("hours")),
              graceDays: Number(f.get("graceDays")),
              dailyPenaltyPaise: Math.round(
                Number(f.get("dailyPenalty")) * 100,
              ),
              capitalPoolPaise: Math.round(
                Number(f.get("capitalPool")) * 100,
              ),
              defaultFeePaise: Math.round(Number(f.get("defaultFee")) * 100),
              registrationFeePaise: Math.round(Number(f.get("regFee")) * 100),
              statutoryRatePercent: Number(f.get("statutoryRate")),
            });
            if (ok) setSavedFlag("collections");
          }}
        >
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Bounce countdown hours (1–168)", "बाऊन्स मुदत तास (१–१६८)")}
            <input
              type="number"
              name="hours"
              required
              min="1"
              max="168"
              defaultValue={collectionSettings.hours}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("EMI retry grace days (0–14)", "हप्ता सवलत दिवस (०–१४)")}
            <input
              type="number"
              name="graceDays"
              required
              min="0"
              max="14"
              defaultValue={collectionSettings.graceDays}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Daily late penalty (₹)", "दररोजचे विलंब शुल्क (₹)")}
            <input
              type="number"
              name="dailyPenalty"
              required
              min="0"
              step="1"
              defaultValue={collectionSettings.dailyPenaltyPaise / 100}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Starting Capital Pool (₹)", "सुरुवातीचे भांडवल (₹)")}
            <input
              type="number"
              name="capitalPool"
              required
              min="0"
              step="1"
              defaultValue={collectionSettings.capitalPoolPaise / 100}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Default Upfront Fee (₹)", "प्रारंभिक प्रक्रिया शुल्क (₹)")}
            <input
              type="number"
              name="defaultFee"
              required
              min="0"
              step="1"
              defaultValue={collectionSettings.defaultFeePaise / 100}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Statutory Rate (% p.a.)", "वार्षिक व्याजदर (% p.a.)")}
            <input
              type="number"
              name="statutoryRate"
              required
              min="0"
              max="100"
              step=".1"
              defaultValue={collectionSettings.statutoryRatePercent}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Onboarding Reg. Fee (₹)", "ग्राहक नोंदणी शुल्क (₹)")}
            <input
              type="number"
              name="regFee"
              required
              min="0"
              step="1"
              defaultValue={collectionSettings.registrationFeePaise / 100}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {busy
                ? tr("Saving…", "जतन होत आहे…")
                : tr("Save lending rules", "कर्ज नियम जतन करा")}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr("Red-Zone Restricted Areas", "रेड-झोन प्रतिबंधित क्षेत्रे")}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                "Addresses matching these localities trigger automatic underwriting warnings and red-zone flags.",
                "या भागातील पत्ते आढळल्यास कर्ज नाकारण्याचा इशारा व रेड-झोन खूण आपोआप लागते.",
              )}
            </p>
          </div>
          {savedFlag === "zones" ? (
            <Badge tone="success">{tr("Updated", "अद्ययावत")}</Badge>
          ) : null}
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {riskZones.map((zone) => (
            <span
              key={zone}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800 ring-1 ring-rose-200"
            >
              {zone}
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const ok = await onSaveRiskZones(
                    riskZones.filter((z) => z !== zone),
                  );
                  if (ok) setSavedFlag("zones");
                }}
                aria-label={`${tr("Remove", "हटवा")} ${zone}`}
                className="rounded-full p-0.5 hover:bg-rose-200"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>

        <form
          className="flex max-w-md gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newZone.trim()) return;
            const ok = await onSaveRiskZones([...riskZones, newZone.trim()]);
            if (ok) {
              setNewZone("");
              setSavedFlag("zones");
            }
          }}
        >
          <input
            type="text"
            placeholder={tr(
              "Add village / locality (e.g. Sanjay Nagar)",
              "गाव / भाग जोडा (उदा. संजय नगर)",
            )}
            value={newZone}
            onChange={(e) => setNewZone(e.target.value)}
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus size={15} /> {tr("Add Zone", "क्षेत्र जोडा")}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(
                "Company Profile & Consent Template",
                "कंपनी माहिती व संमती पत्र नमुना",
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                "Printed on statutory loan receipts and shown in the borrower consent agreement.",
                "कर्ज पावत्या, मराठी अर्ज आणि संमती पत्रावर छापले जाते.",
              )}
            </p>
          </div>
          {savedFlag === "company" ? (
            <Badge tone="success">{tr("Saved", "जतन केले")}</Badge>
          ) : null}
        </div>

        <form
          key={JSON.stringify(companySettings)}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ok = await onSaveCompanySettings({
              name: String(f.get("name")),
              phone: String(f.get("phone")),
              licenseNumber: String(f.get("licenseNumber")),
              address: String(f.get("address")),
              consentTemplate: String(f.get("consentTemplate")),
            });
            if (ok) setSavedFlag("company");
          }}
        >
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Company Name", "कंपनीचे नाव")}
            <input
              required
              name="name"
              defaultValue={companySettings.name}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Helpline Phone", "मदत संपर्क क्रमांक")}
            <input
              required
              name="phone"
              defaultValue={companySettings.phone}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Moneylending License No.", "सावकारी परवाना क्रमांक")}
            <input
              required
              name="licenseNumber"
              defaultValue={companySettings.licenseNumber}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            {tr("Office Address", "कार्यालयाचा पत्ता")}
            <input
              required
              name="address"
              defaultValue={companySettings.address}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
            {tr("Default Consent Letter Text", "संमती पत्राचा मजकूर")}
            <textarea
              required
              name="consentTemplate"
              rows={3}
              defaultValue={companySettings.consentTemplate}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {tr("Save company profile", "कंपनी माहिती जतन करा")}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={20} className="text-teal-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {tr(
                  "Partner & Employee Roles (RBAC)",
                  "भागीदार व कर्मचारी अधिकार (RBAC)",
                )}
              </h2>
              <p className="text-xs text-slate-500">
                {tr(
                  "Control partner and staff access levels (Super Admin, Manager, Collector, Support).",
                  "भागीदार आणि कर्मचाऱ्यांचे अधिकार नियंत्रित करा (सुपर अॅडमिन, व्यवस्थापक, वसुली, मदत कक्ष).",
                )}
              </p>
            </div>
          </div>
          {savedFlag === "staff" ? (
            <Badge tone="success">{tr("Updated", "अद्ययावत")}</Badge>
          ) : null}
        </div>

        {currentRole !== "super_admin" ? (
          <p className="text-sm text-slate-500">
            {tr(
              "Only a Super Admin partner can view or modify team permissions.",
              "फक्त सुपर अॅडमिन भागीदार टीम अधिकार पाहू किंवा बदलू शकतात.",
            )}
          </p>
        ) : (
          <div className="space-y-5">
            <form
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onProvisionStaffMember({
                  name: staffName,
                  email: staffEmail,
                  password: staffPassword,
                  role: staffRole,
                });
                if (ok) {
                  setStaffName("");
                  setStaffEmail("");
                  setStaffPassword("");
                  setSavedFlag("staff");
                }
              }}
            >
              <input
                required
                placeholder={tr("Partner / Staff Name", "भागीदार / कर्मचाऱ्याचे नाव")}
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                required
                type="email"
                placeholder={tr("Work email", "कामाचा ईमेल")}
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                required
                type="password"
                minLength={6}
                placeholder={tr("Initial password", "प्रारंभिक पासवर्ड")}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="super_admin">
                  {tr("Super Admin (Partner)", "सुपर अॅडमिन (भागीदार)")}
                </option>
                <option value="manager">{trRole("manager", lang)}</option>
                <option value="collector">{trRole("collector", lang)}</option>
                <option value="support">{trRole("support", lang)}</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {tr("Add Staff Member", "नवीन कर्मचारी जोडा")}
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {staffMembers.map((member) => {
                const isSelf = Boolean(currentUserId && member.id === currentUserId);
                return (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {member.name ?? member.id}
                    </div>
                    <div className="text-xs text-slate-500">
                      {member.email ?? `UID: ${member.id}`}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      disabled={busy || isSelf}
                      title={
                        isSelf
                          ? tr(
                              "You cannot change your own role",
                              "तुम्ही स्वतःची भूमिका बदलू शकत नाही",
                            )
                          : undefined
                      }
                      value={member.role}
                      onChange={async (e) => {
                        const ok = await onUpdateStaffAccess(
                          member.id,
                          e.target.value as StaffRole,
                          member.active,
                        );
                        if (ok) setSavedFlag("staff");
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold disabled:opacity-60"
                    >
                      <option value="super_admin">{trRole("super_admin", lang)}</option>
                      <option value="manager">{trRole("manager", lang)}</option>
                      <option value="collector">{trRole("collector", lang)}</option>
                      <option value="support">{trRole("support", lang)}</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy || isSelf}
                      title={
                        isSelf
                          ? tr(
                              "You cannot suspend your own account",
                              "तुम्ही स्वतःचे खाते निलंबित करू शकत नाही",
                            )
                          : undefined
                      }
                      onClick={async () => {
                        const ok = await onUpdateStaffAccess(
                          member.id,
                          member.role,
                          !member.active,
                        );
                        if (ok) setSavedFlag("staff");
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                        member.active
                          ? "bg-emerald-50 text-teal-800 hover:bg-emerald-100"
                          : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                      }`}
                    >
                      {member.active
                        ? tr("Active", "सक्रिय")
                        : tr("Suspended", "निलंबित")}
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <IntegrationsVaultSection
        currentRole={currentRole}
        integrations={integrations}
        busy={busy}
        onSaveApiIntegration={onSaveApiIntegration}
      />
    </div>
  );
}
