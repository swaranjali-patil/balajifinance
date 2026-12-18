import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, KeyRound, Pencil, ShieldCheck, Trash2, X } from "lucide-react";
import { Badge } from "../../components/Badge";
import { useI18n } from "../../lib/i18n";
import type {
  IntegrationMode,
  IntegrationProvider,
  IntegrationsSettings,
  MaskedProviderSummary,
  StaffRole,
} from "../../types/domain";

interface IntegrationsVaultSectionProps {
  currentRole: StaffRole;
  integrations: IntegrationsSettings;
  busy: boolean;
  onSaveApiIntegration: (input: {
    provider: IntegrationProvider;
    mode: IntegrationMode;
    fields: Record<string, string>;
    clear?: boolean;
  }) => Promise<boolean>;
}

function formatSavedTime(iso: string | undefined): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface ProviderVaultCardProps {
  title: string;
  icon?: ReactNode;
  meta?: MaskedProviderSummary;
  isEditing: boolean;
  busy: boolean;
  unconfiguredBadge: { tone: "warning" | "neutral"; label: string };
  summaryDetails: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onClear: () => void;
  onSubmit: () => void;
  saveLabel: string;
  updateLabel: string;
  children: ReactNode;
}

function ProviderVaultCard({
  title,
  icon,
  meta,
  isEditing,
  busy,
  unconfiguredBadge,
  summaryDetails,
  onStartEdit,
  onCancelEdit,
  onClear,
  onSubmit,
  saveLabel,
  updateLabel,
  children,
}: ProviderVaultCardProps) {
  const { tr } = useI18n();
  const configured = Boolean(meta?.configured);
  const showSummary = configured && !isEditing;
  const savedAt = formatSavedTime(meta?.updatedAtIso);

  return (
    <div
      className={`rounded-2xl border p-4 transition ${
        showSummary
          ? "border-emerald-200/90 bg-emerald-50/35"
          : "border-slate-200 bg-slate-50"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          {icon}
          <span>{title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {configured ? (
            <Badge tone="success">
              {tr("Configured", "सक्रिय")}
              {meta?.primaryPreview ? ` (${meta.primaryPreview})` : ""}
            </Badge>
          ) : (
            <Badge tone={unconfiguredBadge.tone}>{unconfiguredBadge.label}</Badge>
          )}
          <Badge tone="neutral">
            {(meta?.mode ?? "live").toUpperCase()}
          </Badge>
          {meta?.webhookConfigured ? (
            <Badge tone="info">{tr("Webhook Ready", "वेबहुक तयार")}</Badge>
          ) : null}
        </div>
      </div>

      {showSummary ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-white px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-700">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
            <div>
              <div className="font-semibold text-slate-900">{summaryDetails}</div>
              {savedAt ? (
                <div className="text-[11px] text-slate-500">
                  {tr("Last updated", "शेवटचे अपडेट")}: {savedAt}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onStartEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-teal-600 hover:bg-emerald-50/40 disabled:opacity-50"
            >
              <Pencil size={13} />
              {tr("Edit", "बदला")}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {configured ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClear}
                  className="mr-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  {tr("Remove Keys", "की काढा")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCancelEdit}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <X size={13} />
                  {tr("Cancel", "रद्द करा")}
                </button>
              </>
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
            >
              {configured ? updateLabel : saveLabel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function IntegrationsVaultSection({
  currentRole,
  integrations,
  busy,
  onSaveApiIntegration,
}: IntegrationsVaultSectionProps) {
  const { tr } = useI18n();
  const [savedProvider, setSavedProvider] = useState<string>("");
  const [editing, setEditing] = useState<IntegrationProvider | null>(null);
  const [localError, setLocalError] = useState<string>("");

  const [aadhaarMode, setAadhaarMode] = useState<IntegrationMode>(
    integrations.aadhaar_kyc?.mode ?? "live",
  );
  const [aadhaarApiKey, setAadhaarApiKey] = useState("");

  const [waMode, setWaMode] = useState<IntegrationMode>(
    integrations.whatsapp?.mode ?? "live",
  );
  const [waToken, setWaToken] = useState("");
  const [waPhoneId, setWaPhoneId] = useState("");
  const [waVerifyToken, setWaVerifyToken] = useState("");
  const [waAppSecret, setWaAppSecret] = useState("");

  useEffect(() => {
    if (integrations.aadhaar_kyc?.mode) {
      setAadhaarMode(integrations.aadhaar_kyc.mode);
    }
    if (integrations.whatsapp?.mode) {
      setWaMode(integrations.whatsapp.mode);
    }
  }, [
    integrations.aadhaar_kyc?.mode,
    integrations.whatsapp?.mode,
  ]);

  const aadhaarMeta = integrations.aadhaar_kyc;
  const waMeta = integrations.whatsapp;

  async function saveAadhaar() {
    setLocalError("");
    if (
      aadhaarMode === "live" &&
      !aadhaarApiKey.trim() &&
      !aadhaarMeta?.primaryPreview
    ) {
      setLocalError(
        tr(
          "Enter your QuickEKYC API Key before saving Live mode (or select Sandbox).",
          "लाइव्ह मोड जतन करण्यापूर्वी QuickEKYC API की टाका (किंवा सँडबॉक्स निवडा).",
        ),
      );
      return;
    }
    const ok = await onSaveApiIntegration({
      provider: "aadhaar_kyc",
      mode: aadhaarMode,
      fields: { apiKey: aadhaarApiKey.trim() },
    });
    if (ok) {
      setAadhaarApiKey("");
      setEditing(null);
      setSavedProvider("aadhaar_kyc");
    }
  }

  async function saveWhatsApp() {
    setLocalError("");
    if (!waMeta?.configured && (!waPhoneId.trim() || !waToken.trim())) {
      setLocalError(
        tr(
          "Enter both Phone Number ID and Permanent Access Token.",
          "Phone Number ID आणि Permanent Access Token दोन्ही भरा.",
        ),
      );
      return;
    }
    const ok = await onSaveApiIntegration({
      provider: "whatsapp",
      mode: waMode,
      fields: {
        phoneNumberId: waPhoneId.trim(),
        accessToken: waToken.trim(),
        verifyToken: waVerifyToken.trim(),
        appSecret: waAppSecret.trim(),
      },
    });
    if (ok) {
      setWaPhoneId("");
      setWaToken("");
      setWaVerifyToken("");
      setWaAppSecret("");
      setEditing(null);
      setSavedProvider("whatsapp");
    }
  }

  async function clearProvider(provider: IntegrationProvider) {
    setLocalError("");
    const ok = await onSaveApiIntegration({
      provider,
      mode: "live",
      fields: {},
      clear: true,
    });
    if (ok) {
      setEditing(null);
      setSavedProvider("");
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <KeyRound size={20} className="text-teal-700" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {tr(
                "API Integrations Vault (Firebase Server-Only)",
                "API की व्हॉल्ट (फायरबेस सुरक्षित सर्व्हर स्टोरेज)",
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {tr(
                "Keys are stored directly in Super-Admin-locked Firestore (works on Firebase Spark Plan — zero Cloud Functions required, never saved in code or localStorage).",
                "API की थेट सुरक्षित फायरबेस स्टोरेजमध्ये जतन होतात (फायरबेस फ्री Spark प्लॅनवर चालते — कोडमध्ये किंवा स्थानिक पातळीवर सेव्ह होत नाहीत).",
              )}
            </p>
          </div>
        </div>
        {savedProvider ? (
          <Badge tone="success">
            {tr("Vault Updated", "सुरक्षित जतन केले")}
          </Badge>
        ) : null}
      </div>

      {localError ? (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
        >
          {localError}
        </div>
      ) : null}

      {currentRole !== "super_admin" ? (
        <p className="text-sm text-slate-500">
          {tr(
            "Only a Super Admin partner can configure or rotate live API credentials.",
            "फक्त सुपर अॅडमिन भागीदार API की जोडू किंवा बदलू शकतात.",
          )}
        </p>
      ) : (
        <div className="space-y-4">
          {/* 1. QuickEKYC Aadhaar OTP API */}
          <ProviderVaultCard
            title={tr(
              "QuickEKYC Aadhaar Verification API",
              "QuickEKYC आधार OTP पडताळणी API",
            )}
            icon={<ShieldCheck size={16} className="text-teal-700" />}
            meta={aadhaarMeta}
            isEditing={editing === "aadhaar_kyc"}
            busy={busy}
            unconfiguredBadge={{
              tone: "warning",
              label: tr("Not configured", "सेट नाही"),
            }}
            summaryDetails={
              aadhaarMeta?.mode === "sandbox"
                ? tr(
                    "Sandbox Testing Active (Use OTP 123456 for Walk-In Auto-Fill)",
                    "सँडबॉक्स मोड सक्रिय (आधार ऑटो-फिलसाठी OTP 123456 वापरा)",
                  )
                : `${tr("Live Key Active", "लाइव्ह की सक्रिय")}: ${aadhaarMeta?.primaryPreview || "Saved"}`
            }
            onStartEdit={() => {
              setLocalError("");
              setAadhaarMode(aadhaarMeta?.mode ?? "live");
              setEditing("aadhaar_kyc");
            }}
            onCancelEdit={() => {
              setLocalError("");
              setAadhaarApiKey("");
              setEditing(null);
            }}
            onClear={() => void clearProvider("aadhaar_kyc")}
            onSubmit={() => void saveAadhaar()}
            saveLabel={tr("Save QuickEKYC API", "QuickEKYC API जतन करा")}
            updateLabel={tr("Update QuickEKYC API", "QuickEKYC API अपडेट करा")}
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                value={aadhaarMode}
                onChange={(e) =>
                  setAadhaarMode(e.target.value as IntegrationMode)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="live">
                  {tr("Live Mode (QuickEKYC)", "लाइव्ह मोड (QuickEKYC)")}
                </option>
                <option value="sandbox">
                  {tr("Sandbox (OTP 123456)", "सँडबॉक्स (OTP 123456)")}
                </option>
              </select>
              <input
                type="password"
                placeholder={
                  aadhaarMeta?.primaryPreview
                    ? `${tr("Enter new key to replace", "बदलण्यासाठी नवीन की टाका")} (${aadhaarMeta.primaryPreview})`
                    : tr("QuickEKYC API Key", "QuickEKYC API Key")
                }
                value={aadhaarApiKey}
                onChange={(e) => setAadhaarApiKey(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </ProviderVaultCard>

          {/* 2. Meta WhatsApp Business Cloud API */}
          <ProviderVaultCard
            title={tr(
              "Meta WhatsApp Business Cloud API",
              "मेटा व्हॉट्सअॅप बिझनेस क्लाउड API",
            )}
            meta={waMeta}
            isEditing={editing === "whatsapp"}
            busy={busy}
            unconfiguredBadge={{
              tone: "warning",
              label: tr("Pending Approval", "मंजुरी प्रतीक्षेत"),
            }}
            summaryDetails={`${tr("Phone ID", "फोन ID")}: ${waMeta?.primaryPreview || "—"} · ${tr("Token", "टोकन")}: ${waMeta?.secretPreview || "—"}`}
            onStartEdit={() => {
              setLocalError("");
              setWaMode(waMeta?.mode ?? "live");
              setEditing("whatsapp");
            }}
            onCancelEdit={() => {
              setLocalError("");
              setWaPhoneId("");
              setWaToken("");
              setWaVerifyToken("");
              setWaAppSecret("");
              setEditing(null);
            }}
            onClear={() => void clearProvider("whatsapp")}
            onSubmit={() => void saveWhatsApp()}
            saveLabel={tr("Save WhatsApp API", "व्हॉट्सअॅप API जतन करा")}
            updateLabel={tr("Update WhatsApp API", "व्हॉट्सअॅप API अपडेट करा")}
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <select
                value={waMode}
                onChange={(e) => setWaMode(e.target.value as IntegrationMode)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="live">{tr("Live Mode", "लाइव्ह मोड")}</option>
                <option value="sandbox">{tr("Sandbox Mode", "सँडबॉक्स मोड")}</option>
              </select>
              <input
                type="text"
                placeholder={
                  waMeta?.primaryPreview
                    ? `${tr("Phone Number ID", "फोन नंबर ID")} (${waMeta.primaryPreview})`
                    : tr("Phone Number ID", "Phone Number ID")
                }
                value={waPhoneId}
                onChange={(e) => setWaPhoneId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="password"
                placeholder={
                  waMeta?.secretPreview
                    ? `${tr("Access Token", "अॅक्सेस टोकन")} (${waMeta.secretPreview})`
                    : tr("Permanent Access Token", "Permanent Access Token")
                }
                value={waToken}
                onChange={(e) => setWaToken(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder={tr("Webhook Verify Token", "वेबहुक व्हेरिफाय टोकन")}
                value={waVerifyToken}
                onChange={(e) => setWaVerifyToken(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="password"
                placeholder={tr("Meta App Secret", "मेटा अॅप सिक्रेट")}
                value={waAppSecret}
                onChange={(e) => setWaAppSecret(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
              />
            </div>
          </ProviderVaultCard>
        </div>
      )}
    </section>
  );
}
