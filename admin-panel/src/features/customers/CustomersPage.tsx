import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Lock,
  MapPin,
  Pencil,
  Printer,
  RefreshCw,
  ShieldAlert,
  Search,
  Unlock,
  Upload,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { Badge } from "../../components/Badge";
import { Modal } from "../../components/Modal";
import {
  formatDateTimeIst,
  formatInr,
  loanBalancePaise,
} from "../../lib/formatters";
import { useI18n } from "../../lib/i18n";
import {
  trDocLabel,
  trFrequency,
  trGender,
  trKycStatus,
  trPurpose,
  trRelation,
} from "../../lib/i18nLabels";
import { printMarathiApplicationForm } from "../../lib/printForms";
import { findMatchingRedZones } from "../../lib/schedule";
import type {
  AutoPayStatus,
  CompanySettings,
  Customer,
  KycStatus,
  Loan,
  TelemetryRecord,
} from "../../types/domain";

interface CustomersPageProps {
  customers: Customer[];
  loans: Loan[];
  telemetryMap: Map<string, TelemetryRecord>;
  companySettings: CompanySettings;
  riskZones: string[];
  busy: boolean;
  onOpenNewCustomer: () => void;
  onReviewKyc: (
    customerId: string,
    review: {
      kycStatus: KycStatus;
      kycRemarks: string;
      cibilScore?: number;
      redZoneFlagged: boolean;
    },
  ) => Promise<boolean>;
  onEditCustomer: (
    customerId: string,
    updates: {
      name?: string;
      phone?: string;
      address?: string;
      village?: string;
      caste?: string;
      pan?: string;
      loanPurpose?: string;
      cibilScore?: number;
      livePhoto?: string;
    },
  ) => Promise<boolean>;
  onToggleFreeze: (
    customerId: string,
    options: {
      accountFrozen: boolean;
      freezeReason?: string;
      autoPayStatus?: AutoPayStatus;
    },
  ) => Promise<boolean>;
  onInspectLoan: (loan: Loan) => void;
}

function kycTone(status?: KycStatus) {
  if (status === "verified") return "success";
  if (status === "rejected") return "danger";
  if (status === "submitted") return "warning";
  return "neutral";
}

function normalizeTenDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function CustomersPage({
  customers,
  loans,
  telemetryMap,
  companySettings,
  riskZones,
  busy,
  onOpenNewCustomer,
  onReviewKyc,
  onEditCustomer,
  onToggleFreeze,
  onInspectLoan,
}: CustomersPageProps) {
  const { lang, tr } = useI18n();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string } | null>(
    null,
  );
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editVillage, setEditVillage] = useState("");
  const [editCaste, setEditCaste] = useState("");
  const [editPan, setEditPan] = useState("");
  const [editPurpose, setEditPurpose] = useState("");
  const [editCibil, setEditCibil] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const closeCamera = () => {
    stopCameraStream();
    setCameraOpen(false);
    setCameraError("");
  };

  const openCamera = async (facing: "user" | "environment" = cameraFacing) => {
    stopCameraStream();
    setCameraError("");
    setCameraFacing(facing);
    setCameraOpen(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        tr(
          "Camera is not supported in this browser or context (requires HTTPS or localhost).",
          "या ब्राउझरमध्ये कॅमेरा समर्थित नाही (HTTPS किंवा localhost आवश्यक आहे).",
        ),
      );
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setCameraError(
        tr(
          `Unable to access camera${msg ? ` (${msg})` : ""}. Please allow camera permission or upload a photo instead.`,
          `कॅमेरा सुरू करता आला नाही${msg ? ` (${msg})` : ""}. कृपया कॅमेरा परवानगी द्या किंवा फोटो अपलोड करा.`,
        ),
      );
    }
  };

  const switchCamera = () => {
    const nextFacing = cameraFacing === "user" ? "environment" : "user";
    void openCamera(nextFacing);
  };

  const saveLivePhotoDataUrl = async (dataUrl: string) => {
    if (!selectedCustomer) return;
    const ok = await onEditCustomer(selectedCustomer.id, { livePhoto: dataUrl });
    if (ok) {
      closeCamera();
    }
  };

  const captureLivePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    void saveLivePhotoDataUrl(dataUrl);
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  function openEditModal(customer: Customer) {
    setEditingCustomer(customer);
    setEditName(customer.name || "");
    setEditPhone(customer.phone || "");
    setEditAddress(customer.address || "");
    setEditVillage(customer.village || "");
    setEditCaste(customer.caste || "");
    setEditPan(customer.pan || "");
    setEditPurpose(customer.loanPurpose || "");
    setEditCibil(customer.cibilScore ? String(customer.cibilScore) : "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCustomer) return;
    const parsedCibil = Number(editCibil);
    const ok = await onEditCustomer(editingCustomer.id, {
      name: editName,
      phone: editPhone,
      address: editAddress,
      village: editVillage,
      caste: editCaste,
      pan: editPan,
      loanPurpose: editPurpose,
      cibilScore:
        editCibil.trim() && Number.isFinite(parsedCibil)
          ? parsedCibil
          : undefined,
    });
    if (ok) {
      setEditingCustomer(null);
    }
  }
  const [remarksInput, setRemarksInput] = useState("");
  const [cibilInput, setCibilInput] = useState("");
  const [freezeReasonInput, setFreezeReasonInput] = useState("");
  const [autoPayInput, setAutoPayInput] = useState<AutoPayStatus>("pending");

  const selectedCustomer = selectedId
    ? customers.find((c) => c.id === selectedId) ?? null
    : null;

  const filtered = customers.filter((customer) =>
    `${customer.name} ${customer.phone} ${customer.registrationId ?? ""} ${customer.address ?? ""} ${customer.village ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const selectedLoans = selectedCustomer
    ? loans.filter((l) => l.uid === selectedCustomer.id)
    : [];

  function openCustomer(customer: Customer) {
    setSelectedId(customer.id);
    setRemarksInput(customer.kycRemarks ?? "");
    setCibilInput(customer.cibilScore ? String(customer.cibilScore) : "");
    setFreezeReasonInput(
      customer.freezeReason ??
        tr(
          "Overdue EMI / Admin freeze",
          "थकीत हप्ता / कार्यालयाकडून मोबाइल बंद",
        ),
    );
    setAutoPayInput(customer.autoPayStatus ?? "pending");
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-bold text-slate-900">
          {tr("Customer directory", "ग्राहक यादी")}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative flex items-center">
            <Search size={16} className="absolute left-3 text-slate-400" />
            <input
              type="search"
              placeholder={tr(
                "Search name, phone, ID, area",
                "नाव, फोन, नोंदणी क्र., गाव शोधा",
              )}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-64 rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onOpenNewCustomer}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
          >
            <UserPlus size={15} />{" "}
            {tr("Register Walk-In Customer", "नवीन ग्राहक नोंदवा")}
          </button>
        </div>
      </div>

      {!customers.length ? (
        <p className="text-sm text-slate-500">
          {tr(
            "Register walk-in customers above or wait for borrowers to sign in via mobile OTP.",
            "वरील बटणावरून नवीन ग्राहक नोंदवा किंवा मोबाइल OTP लॉगिनची प्रतीक्षा करा.",
          )}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <th className="px-3 py-3 font-semibold">
                  {tr("Customer / Reg ID", "ग्राहक / नोंदणी क्र.")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Phone", "मोबाइल")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Area / Zone", "परिसर / विभाग")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Loans", "कर्जे")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Outstanding", "थकीत रक्कम")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("KYC / Access", "KYC / मोबाइल स्थिती")}
                </th>
                <th className="px-3 py-3 font-semibold">
                  {tr("Details", "तपशील")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((customer) => {
                const userLoans = loans.filter((l) => l.uid === customer.id);
                const outstanding = userLoans.reduce(
                  (sum, l) => sum + loanBalancePaise(l),
                  0,
                );
                const matchedZones = findMatchingRedZones(
                  `${customer.address ?? ""} ${customer.village ?? ""}`,
                  riskZones,
                );
                const isRedZone =
                  customer.redZoneFlagged || matchedZones.length > 0;

                return (
                  <tr key={customer.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3.5 font-semibold text-slate-900">
                      <div>{customer.name}</div>
                      {customer.registrationId ? (
                        <div className="font-mono text-[11px] font-normal text-slate-500">
                          {customer.registrationId}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3.5 text-slate-600">
                      {customer.phone}
                    </td>
                    <td className="px-3 py-3.5">
                      {isRedZone ? (
                        <Badge tone="danger">
                          {tr("Red Zone", "रेड झोन")}
                          {matchedZones.length
                            ? `: ${matchedZones[0]}`
                            : ""}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {customer.village || customer.address || "—"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-slate-700">
                      {userLoans.length}
                    </td>
                    <td className="px-3 py-3.5 font-medium text-slate-900">
                      {formatInr(outstanding)}
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={kycTone(customer.kycStatus)}>
                          {trKycStatus(customer.kycStatus, lang)}
                        </Badge>
                        {customer.accountFrozen ||
                        customer.autoPayStatus === "cancelled" ? (
                          <Badge tone="danger">{tr("Frozen", "बंद (फ्रीझ)")}</Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {(() => {
                          const rowFrozen = Boolean(
                            customer.accountFrozen ||
                              customer.autoPayStatus === "cancelled",
                          );
                          return (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onToggleFreeze(customer.id, {
                                  accountFrozen: !rowFrozen,
                                  freezeReason: rowFrozen
                                    ? ""
                                    : "Overdue EMI / Admin freeze",
                                })
                              }
                              className={
                                rowFrozen
                                  ? "inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                                  : "inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                              }
                            >
                              {rowFrozen ? (
                                <>
                                  <Unlock size={13} />
                                  {tr("Unfreeze", "अनफ्रीझ")}
                                </>
                              ) : (
                                <>
                                  <Lock size={13} />
                                  {tr("Freeze", "फ्रीझ")}
                                </>
                              )}
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => openEditModal(customer)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil size={13} />
                          {tr("Edit", "संपादित करा")}
                        </button>
                        <button
                          type="button"
                          onClick={() => openCustomer(customer)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-emerald-100"
                        >
                          {tr("Profile & Freeze", "प्रोफाइल व फ्रीझ")}{" "}
                          <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedCustomer ? (
        <Modal
          title={selectedCustomer.name}
          subtitle={`${selectedCustomer.phone}${selectedCustomer.registrationId ? ` · ${tr("Reg ID:", "नोंदणी क्र.:")} ${selectedCustomer.registrationId}` : ""}`}
          onClose={() => setSelectedId(null)}
          disabled={busy}
        >
          {(() => {
            const zoneHits = findMatchingRedZones(
              `${selectedCustomer.address ?? ""} ${selectedCustomer.village ?? ""}`,
              riskZones,
            );
            const isRedZone =
              selectedCustomer.redZoneFlagged || zoneHits.length > 0;
            const telemetry = telemetryMap.get(selectedCustomer.id);
            const contactSet = new Set(telemetry?.contactPhones ?? []);

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge tone={kycTone(selectedCustomer.kycStatus)}>
                      KYC: {trKycStatus(selectedCustomer.kycStatus, lang)}
                    </Badge>
                    {selectedCustomer.accountFrozen ||
                    selectedCustomer.autoPayStatus === "cancelled" ? (
                      <Badge tone="danger">
                        {tr("Mobile App Frozen", "मोबाइल अॅप बंद (फ्रीझ)")}
                      </Badge>
                    ) : (
                      <Badge tone="success">
                        {tr("Mobile Active", "मोबाइल सक्रिय")}
                      </Badge>
                    )}
                    {selectedCustomer.autoPayStatus === "cancelled" ? (
                      <Badge tone="danger">
                        {tr("AutoPay Cancelled Alert", "ऑटोपे रद्द सूचना")}
                      </Badge>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      printMarathiApplicationForm({
                        company: companySettings,
                        customer: selectedCustomer,
                        loan: selectedLoans[0],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Printer size={13} />{" "}
                    {tr("Print Marathi Form / Undertaking", "मराठी अर्ज / हमीपत्र प्रिंट करा")}
                  </button>
                </div>

                {isRedZone ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                    <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold">
                        {tr("Red-Zone Area Alert", "रेड-झोन क्षेत्राचा इशारा")}
                      </div>
                      <div>
                        {tr(
                          "Address matches restricted area",
                          "पत्ता प्रतिबंधित क्षेत्रात आढळला",
                        )}
                        {zoneHits.length ? `: ${zoneHits.join(", ")}` : ""}.
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr("Aadhaar (Masked):", "आधार क्रमांक:")}
                    </span>{" "}
                    {selectedCustomer.aadhaarMasked ??
                      tr("Not submitted", "सादर नाही")}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr("PAN:", "पॅन:")}
                    </span>{" "}
                    {selectedCustomer.pan ?? tr("Not submitted", "सादर नाही")}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr("Gender / DOB / Caste:", "लिंग / जन्मतारीख / जात:")}
                    </span>{" "}
                    {selectedCustomer.gender
                      ? trGender(selectedCustomer.gender, lang)
                      : "—"}{" "}
                    {selectedCustomer.dob ? `· ${selectedCustomer.dob}` : ""} /{" "}
                    {selectedCustomer.caste || "—"}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr("Loan Purpose:", "कर्जाचे कारण:")}
                    </span>{" "}
                    {selectedCustomer.loanPurpose
                      ? trPurpose(selectedCustomer.loanPurpose, lang)
                      : "—"}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-slate-900">
                      {tr("Address:", "पत्ता:")}
                    </span>{" "}
                    {selectedCustomer.address ??
                      tr("Not provided", "दिलेला नाही")}
                    {selectedCustomer.village
                      ? ` (${selectedCustomer.village})`
                      : ""}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr("Registered:", "नोंदणी वेळ:")}
                    </span>{" "}
                    {formatDateTimeIst(selectedCustomer.created, lang)}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr("GPS Location:", "GPS लोकेशन:")}
                    </span>{" "}
                    {typeof telemetry?.latitude === "number" &&
                    typeof telemetry?.longitude === "number" ? (
                      <a
                        href={`https://maps.google.com/?q=${telemetry.latitude},${telemetry.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                      >
                        <MapPin size={12} />
                        {telemetry.latitude.toFixed(4)},{" "}
                        {telemetry.longitude.toFixed(4)}
                      </a>
                    ) : (
                      <span>
                        {telemetry?.locationConsent
                          ? tr(
                              "Consented (awaiting fix)",
                              "परवानगी दिली (स्थान प्रतीक्षेत)",
                            )
                          : tr("Awaiting mobile app", "मोबाइल अॅप प्रतीक्षेत")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5 text-xs">
                  <div className="flex items-center justify-between font-bold uppercase tracking-wider text-rose-900">
                    <span>
                      {tr(
                        "Instant Mobile Freeze & AutoPay Mandate",
                        "तात्काळ मोबाइल फ्रीझ व ऑटोपे नियंत्रण",
                      )}
                    </span>
                    <span>
                      {tr("Contacts synced:", "संपर्क सिंक:")}{" "}
                      {telemetry?.contactsConsent
                        ? telemetry.contactCount ?? contactSet.size
                        : tr("Pending", "प्रलंबित")}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder={tr(
                        "Freeze reason shown on borrower phone",
                        "ग्राहकाच्या मोबाइलवर दिसणारे कारण",
                      )}
                      value={freezeReasonInput}
                      onChange={(e) => setFreezeReasonInput(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <select
                      value={autoPayInput}
                      onChange={(e) =>
                        setAutoPayInput(e.target.value as AutoPayStatus)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    >
                      <option value="pending">
                        {tr("AutoPay: Pending", "ऑटोपे: प्रलंबित")}
                      </option>
                      <option value="active">
                        {tr("AutoPay: Active", "ऑटोपे: सक्रिय")}
                      </option>
                      <option value="cancelled">
                        {tr("AutoPay: Cancelled (Alert)", "ऑटोपे: रद्द (सूचना)")}
                      </option>
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onToggleFreeze(selectedCustomer.id, {
                          accountFrozen: true,
                          freezeReason: freezeReasonInput,
                          autoPayStatus: autoPayInput,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <Lock size={13} />{" "}
                      {tr("Freeze Mobile Now", "मोबाइल तात्काळ फ्रीझ करा")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onToggleFreeze(selectedCustomer.id, {
                          accountFrozen: false,
                          autoPayStatus:
                            autoPayInput === "cancelled"
                              ? "active"
                              : autoPayInput,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Unlock size={13} />{" "}
                      {tr(
                        "Unfreeze / Save AutoPay",
                        "मोबाइल सुरू करा / ऑटोपे जतन करा",
                      )}
                    </button>
                  </div>
                </div>

                {selectedCustomer.kycDocs &&
                Object.values(selectedCustomer.kycDocs).some(Boolean) ? (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {tr("Uploaded KYC Documents", "अपलोड केलेली KYC कागदपत्रे")}
                    </h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {Object.entries(selectedCustomer.kycDocs)
                        .filter(([, url]) => Boolean(url))
                        .map(([label, url]) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() =>
                              setPreviewDoc({ label, url: String(url) })
                            }
                            className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-teal-600"
                          >
                            <img
                              src={String(url)}
                              alt={trDocLabel(label, lang)}
                              className="h-20 w-full object-cover"
                            />
                            <div className="truncate px-2 py-1 text-[11px] font-semibold text-teal-800">
                              {trDocLabel(label, lang)}
                            </div>
                          </button>
                        ))}
                      {!selectedCustomer.kycDocs?.livePhoto ? (
                        <button
                          type="button"
                          onClick={() => void openCamera("user")}
                          className="flex h-full min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-teal-400 bg-teal-50/50 p-2 text-center text-xs font-semibold text-teal-800 transition hover:bg-teal-50"
                        >
                          <Camera size={18} />
                          <span>{tr("Add Live Photo", "थेट फोटो जोडा")}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div>
                  <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    {tr(
                      `Family & Friend References (${selectedCustomer.references?.length ?? 0})`,
                      `कुटुंब व मित्र संदर्भ (${selectedCustomer.references?.length ?? 0})`,
                    )}
                  </h3>
                  {!selectedCustomer.references?.length ? (
                    <p className="text-xs text-slate-500">
                      {tr(
                        "No reference contacts submitted yet.",
                        "अद्याप कोणतेही संदर्भ क्रमांक सादर केलेले नाहीत.",
                      )}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedCustomer.references.map((ref, idx) => {
                        const refTen = normalizeTenDigits(ref.phone);
                        const hasSyncedContacts = Boolean(
                          telemetry?.contactsConsent,
                        );
                        const inPhoneBook =
                          hasSyncedContacts && contactSet.has(refTen);

                        return (
                          <div
                            key={`${ref.phone}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">
                                {ref.name}
                              </span>{" "}
                              <span className="text-slate-500">
                                ({trRelation(ref.relation, lang)})
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-slate-700">
                                {ref.phone}
                              </span>
                              {hasSyncedContacts ? (
                                inPhoneBook ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                    <CheckCircle2 size={12} />{" "}
                                    {tr("In contacts", "संपर्क यादीत आहे")}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                    <XCircle size={12} />{" "}
                                    {tr("Not in contacts", "संपर्क यादीत नाही")}
                                  </span>
                                )
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    {tr("KYC & Underwriting Review", "KYC व कर्ज पात्रता तपासणी")}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      {tr("CIBIL Score (optional)", "सिबिल स्कोअर (ऐच्छिक)")}
                      <input
                        type="number"
                        min="300"
                        max="900"
                        placeholder={tr("e.g. 740", "उदा. 740")}
                        value={cibilInput}
                        onChange={(e) => setCibilInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      {tr("Review remarks", "तपासणी शेरा")}
                      <input
                        type="text"
                        placeholder={tr(
                          "Verified / Rejection reason",
                          "मंजूर / नाकारण्याचे कारण",
                        )}
                        value={remarksInput}
                        onChange={(e) => setRemarksInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy || isRedZone}
                      onClick={async () => {
                        const ok = await onReviewKyc(selectedCustomer.id, {
                          kycStatus: "verified",
                          kycRemarks: remarksInput || "Verified by staff",
                          cibilScore: cibilInput
                            ? Number(cibilInput)
                            : undefined,
                          redZoneFlagged: isRedZone,
                        });
                        if (ok) setSelectedId(null);
                      }}
                      className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      {tr("Approve KYC", "KYC मंजूर करा")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const ok = await onReviewKyc(selectedCustomer.id, {
                          kycStatus: "rejected",
                          kycRemarks:
                            remarksInput ||
                            (isRedZone
                              ? "Restricted Red-Zone address"
                              : "KYC rejected"),
                          cibilScore: cibilInput
                            ? Number(cibilInput)
                            : undefined,
                          redZoneFlagged: isRedZone,
                        });
                        if (ok) setSelectedId(null);
                      }}
                      className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {tr("Reject KYC", "KYC नाकारा")}
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-bold text-slate-900">
                    {tr(
                      `Loan History (${selectedLoans.length})`,
                      `कर्ज इतिहास (${selectedLoans.length})`,
                    )}
                  </h3>
                  {selectedLoans.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {tr("No loans issued yet.", "अद्याप कोणतेही कर्ज दिलेले नाही.")}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedLoans.map((loan) => (
                        <div
                          key={loan.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {tr("Sanctioned", "मंजूर")}{" "}
                              {formatInr(loan.principal)} ·{" "}
                              {trFrequency(loan.frequency ?? "monthly", lang)}
                            </div>
                            <div className="text-xs text-slate-500">
                              {tr("Outstanding", "थकीत")}{" "}
                              {formatInr(loanBalancePaise(loan))} ·{" "}
                              {loan.rows.length} {tr("EMIs", "हप्ते")}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(null);
                              onInspectLoan(loan);
                            }}
                            className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-emerald-100"
                          >
                            {tr("Open", "उघडा")}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </Modal>
      ) : null}

      {editingCustomer ? (
        <Modal
          title={tr("Edit Customer Details", "ग्राहक तपशील संपादित करा")}
          onClose={() => setEditingCustomer(null)}
        >
          <form onSubmit={handleSaveEdit} className="space-y-3 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-semibold text-slate-700">
                {tr("Full Name", "पूर्ण नाव")}
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block font-semibold text-slate-700">
                {tr("Phone", "मोबाईल")}
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <label className="block font-semibold text-slate-700">
              {tr("Full Address", "पूर्ण पत्ता")}
              <input
                type="text"
                required
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-semibold text-slate-700">
                {tr("Village / City", "गाव / शहर")}
                <input
                  type="text"
                  value={editVillage}
                  onChange={(e) => setEditVillage(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block font-semibold text-slate-700">
                {tr("Caste / Category", "जात / प्रवर्ग")}
                <input
                  type="text"
                  value={editCaste}
                  onChange={(e) => setEditCaste(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block font-semibold text-slate-700">
                {tr("PAN Number", "पॅन क्रमांक")}
                <input
                  type="text"
                  value={editPan}
                  onChange={(e) => setEditPan(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal uppercase"
                />
              </label>
              <label className="block font-semibold text-slate-700">
                {tr("CIBIL Score", "सिबिल स्कोअर")}
                <input
                  type="number"
                  value={editCibil}
                  onChange={(e) => setEditCibil(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <label className="block font-semibold text-slate-700">
              {tr("Loan Purpose", "कर्जाचा उद्देश")}
              <input
                type="text"
                value={editPurpose}
                onChange={(e) => setEditPurpose(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {tr("Cancel", "रद्द करा")}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {tr("Save Changes", "बदल जतन करा")}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {cameraOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Camera size={16} className="text-teal-700" />
                {tr("Capture Live Photo", "थेट फोटो काढा")}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={switchCamera}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw size={12} />
                  {cameraFacing === "user"
                    ? tr("Back Camera", "मागील कॅमेरा")
                    : tr("Front Camera", "पुढील कॅमेरा")}
                </button>
                <button
                  type="button"
                  onClick={closeCamera}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={tr("Close", "बंद करा")}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="p-4">
              {cameraError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  {cameraError}
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-xl bg-slate-900">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`aspect-[4/3] w-full object-cover ${
                      cameraFacing === "user" ? "-scale-x-100" : ""
                    }`}
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-44 w-36 rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.25)]" />
                  </div>
                </div>
              )}
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeCamera}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {tr("Cancel", "रद्द करा")}
                </button>
                {cameraError ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800">
                    <Upload size={14} />
                    {tr("Upload Photo Instead", "फोटो अपलोड करा")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(ev) => {
                        const file = ev.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === "string") {
                            void saveLivePhotoDataUrl(reader.result);
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={captureLivePhoto}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Camera size={14} />
                    {tr("Capture Photo", "फोटो काढा")}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {previewDoc ? (
        <Modal
          title={`${tr("KYC Document", "KYC कागदपत्र")} · ${trDocLabel(previewDoc.label, lang)}`}
          onClose={() => setPreviewDoc(null)}
        >
          <img
            src={previewDoc.url}
            alt={trDocLabel(previewDoc.label, lang)}
            className="max-h-[70vh] w-full rounded-xl border border-slate-200 object-contain"
          />
        </Modal>
      ) : null}
    </section>
  );
}
