import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Edit3,
  KeyRound,
  MapPin,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Badge } from "../../components/Badge";
import { useI18n } from "../../lib/i18n";
import { trDocLabel, trGender, trPurpose } from "../../lib/i18nLabels";
import {
  checkAadhaarMobileMatch,
  matchesUnsaltedMobileHash,
} from "../../lib/quickekyc";
import { findMatchingRedZones } from "../../lib/schedule";
import type {
  AadhaarAutoFillResult,
  CustomerReference,
  IntegrationMode,
  IntegrationProvider,
  IntegrationsSettings,
  KycDocuments,
  KycStatus,
  StaffRole,
} from "../../types/domain";

interface NewCustomerPageProps {
  currentRole: StaffRole;
  integrations: IntegrationsSettings;
  riskZones: string[];
  busy: boolean;
  onBack: () => void;
  onSaved: () => void;
  onSaveApiIntegration: (input: {
    provider: IntegrationProvider;
    mode: IntegrationMode;
    fields: Record<string, string>;
    clear?: boolean;
  }) => Promise<boolean>;
  onRequestAadhaarOtp: (aadhaarNumber: string) => Promise<{
    refId: string;
    aadhaarMasked: string;
    sandbox: boolean;
    message: string;
    preLinkedMobile?: string;
  }>;
  onVerifyAadhaarOtp: (
    refId: string,
    otp: string,
  ) => Promise<AadhaarAutoFillResult>;
  onRegisterWalkIn: (input: {
    phoneTenDigits: string;
    name: string;
    address: string;
    village?: string;
    aadhaarMasked: string;
    pan?: string;
    dob?: string;
    gender: string;
    caste?: string;
    loanPurpose: string;
    cibilScore?: number;
    redZoneFlagged: boolean;
    kycStatus: KycStatus;
    kycRemarks: string;
    kycDocs?: KycDocuments;
    references: CustomerReference[];
  }) => Promise<boolean>;
}

const LOAN_PURPOSES = [
  "Medical",
  "Business",
  "Agriculture",
  "Education",
  "Family Need",
  "Other",
];

function maskAadhaarDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12) return `XXXX-XXXX-${digits.slice(8)}`;
  if (digits.length === 4) return `XXXX-XXXX-${digits}`;
  return "";
}

async function compressFileToDataUrl(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = rawUrl;
  });
  const scale = Math.min(1, 520 / Math.max(img.width, img.height, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.55);
}

export function NewCustomerPage({
  currentRole,
  integrations,
  riskZones,
  busy,
  onBack,
  onSaved,
  onSaveApiIntegration,
  onRequestAadhaarOtp,
  onVerifyAadhaarOtp,
  onRegisterWalkIn,
}: NewCustomerPageProps) {
  const { lang, tr } = useI18n();

  const [phone, setPhone] = useState("");
  const [aadhaar, setAadhaar] = useState("");
  const [aadhaarRefId, setAadhaarRefId] = useState("");
  const [aadhaarOtp, setAadhaarOtp] = useState("");
  const [aadhaarStatus, setAadhaarStatus] = useState("");
  const [aadhaarError, setAadhaarError] = useState("");
  const [aadhaarBusy, setAadhaarBusy] = useState(false);
  const [aadhaarVerified, setAadhaarVerified] = useState(false);
  const [editAutoFilled, setEditAutoFilled] = useState(false);

  const [quickKeyInput, setQuickKeyInput] = useState("");
  const [showKeySetup, setShowKeySetup] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [village, setVillage] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("Male");
  const [aadhaarPhoto, setAadhaarPhoto] = useState("");
  const [aadhaarLinkedMobile, setAadhaarLinkedMobile] = useState("");
  const [aadhaarMobileHash, setAadhaarMobileHash] = useState("");
  const [hashMatched, setHashMatched] = useState(false);
  const [confirmMaskedMobile, setConfirmMaskedMobile] = useState(false);

  const [pan, setPan] = useState("");
  const [caste, setCaste] = useState("");
  const [purpose, setPurpose] = useState("Medical");
  const [cibil, setCibil] = useState("");
  const [docs, setDocs] = useState<KycDocuments>({});
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const [cameraTarget, setCameraTarget] = useState<
    "aadhaarFront" | "aadhaarBack" | "pan" | "selfie"
  >("selfie");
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

  const openCamera = async (
    facing: "user" | "environment" = cameraFacing,
    target: "aadhaarFront" | "aadhaarBack" | "pan" | "selfie" = cameraTarget,
  ) => {
    stopCameraStream();
    setCameraError("");
    setCameraFacing(facing);
    setCameraTarget(target);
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
    void openCamera(nextFacing, cameraTarget);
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
    setDocs((prev) => ({ ...prev, [cameraTarget]: dataUrl }));
    setSubmitError("");
    closeCamera();
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const [famName, setFamName] = useState("");
  const [famPhone, setFamPhone] = useState("");
  const [ref1Name, setRef1Name] = useState("");
  const [ref1Phone, setRef1Phone] = useState("");
  const [ref2Name, setRef2Name] = useState("");
  const [ref2Phone, setRef2Phone] = useState("");
  const [submitError, setSubmitError] = useState("");

  const aadhaarMeta = integrations.aadhaar_kyc;
  const kycReady = Boolean(aadhaarMeta?.configured);
  const needsKeyPrompt = !kycReady || showKeySetup;

  const matchedRedZones = findMatchingRedZones(
    `${address} ${village}`,
    riskZones,
  );
  const isRedZoneBlocked = matchedRedZones.length > 0;
  const mobileMatch = checkAadhaarMobileMatch(phone, aadhaarLinkedMobile);
  const isMobileMatchConfirmed =
    mobileMatch.status === "matched" || hashMatched;
  const isMobileMismatch = aadhaarVerified && mobileMatch.status === "mismatch";
  const isMobileMaskedUnverified =
    aadhaarVerified &&
    mobileMatch.status === "unavailable" &&
    !hashMatched;
  const phoneReady =
    /^[6-9]\d{9}$/.test(phone.replace(/\D/g, "").slice(-10)) &&
    !isMobileMismatch &&
    (!isMobileMaskedUnverified || confirmMaskedMobile);
  const identityReady = Boolean(
    name.trim().length >= 2 &&
      address.trim().length >= 3 &&
      maskAadhaarDigits(aadhaar),
  );

  useEffect(() => {
    let active = true;
    setConfirmMaskedMobile(false);
    if (!aadhaarMobileHash) {
      setHashMatched(false);
      return;
    }
    void matchesUnsaltedMobileHash(phone, aadhaarMobileHash).then((ok) => {
      if (active) setHashMatched(ok);
    });
    return () => {
      active = false;
    };
  }, [phone, aadhaarMobileHash]);

  async function handleSaveQuickKey(mode: IntegrationMode) {
    setAadhaarError("");
    if (mode === "live" && !quickKeyInput.trim()) {
      setAadhaarError(
        tr(
          "Paste your QuickEKYC API key first, or click Use Sandbox.",
          "आधी तुमची QuickEKYC API की पेस्ट करा किंवा सँडबॉक्स निवडा.",
        ),
      );
      return;
    }
    setKeyBusy(true);
    try {
      const ok = await onSaveApiIntegration({
        provider: "aadhaar_kyc",
        mode,
        fields: mode === "live" ? { apiKey: quickKeyInput.trim() } : {},
      });
      if (ok) {
        setQuickKeyInput("");
        setShowKeySetup(false);
        setAadhaarStatus(
          mode === "sandbox"
            ? tr(
                "Sandbox mode enabled — use OTP 123456 to auto-fill Aadhaar.",
                "सँडबॉक्स मोड सक्रिय — आधार माहितीसाठी OTP 123456 वापरा.",
              )
            : tr(
                "QuickEKYC API Key saved to Firebase! You can send Aadhaar OTP now.",
                "QuickEKYC API की फायरबेसवर जतन झाली! आता आधार OTP पाठवा.",
              ),
        );
      }
    } finally {
      setKeyBusy(false);
    }
  }

  async function handleSendAadhaarOtp() {
    setAadhaarBusy(true);
    setAadhaarStatus("");
    setAadhaarError("");
    try {
      const res = await onRequestAadhaarOtp(aadhaar);
      setAadhaarRefId(res.refId);
      if (res.preLinkedMobile) {
        setAadhaarLinkedMobile(res.preLinkedMobile);
        const preCheck = checkAadhaarMobileMatch(phone, res.preLinkedMobile);
        if (phone.trim() && preCheck.status === "mismatch") {
          setAadhaarError(
            tr(
              `Enter the Aadhaar-registered mobile number (${preCheck.maskedDisplay}, ending in ${preCheck.expectedSuffix}) before verifying OTP.`,
              `OTP पडताळण्यापूर्वी आधारशी नोंदणीकृत मोबाइल क्रमांक (${preCheck.maskedDisplay}, शेवटचे अंक ${preCheck.expectedSuffix}) टाका.`,
            ),
          );
          return;
        }
      }
      setAadhaarStatus(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      setAadhaarError(msg);
      if (msg.toLowerCase().includes("missing") || msg.toLowerCase().includes("rules")) {
        setShowKeySetup(true);
      }
    } finally {
      setAadhaarBusy(false);
    }
  }

  async function handleVerifyAadhaarOtp() {
    setAadhaarBusy(true);
    setAadhaarError("");
    try {
      const res = await onVerifyAadhaarOtp(aadhaarRefId, aadhaarOtp);
      setName(res.profile.name);
      setAddress(res.profile.address);
      setVillage(res.profile.village);
      setDob(res.profile.dob);
      const linkedMobile = res.profile.aadhaarMobile ?? "";
      const linkedHash = res.profile.mobileHash ?? "";
      setAadhaarLinkedMobile(linkedMobile);
      setAadhaarMobileHash(linkedHash);
      setConfirmMaskedMobile(false);
      const linkedDigits = linkedMobile.replace(/\D/g, "").slice(-10);
      const effectivePhone =
        !phone.trim() && /^[6-9]\d{9}$/.test(linkedDigits) ? linkedDigits : phone;
      if (!phone.trim() && /^[6-9]\d{9}$/.test(linkedDigits)) {
        setPhone(linkedDigits);
      }
      const g = res.profile.gender.toLowerCase();
      setGender(
        g.startsWith("f") ? "Female" : g.startsWith("m") ? "Male" : "Other",
      );
      if (res.profile.profileImage) {
        setAadhaarPhoto(res.profile.profileImage);
        if (res.profile.profileImage.length < 150000) {
          setDocs((prev) =>
            prev.selfie ? prev : { ...prev, selfie: res.profile.profileImage },
          );
        }
      }
      setAadhaarVerified(true);
      setEditAutoFilled(false);
      setAadhaarRefId("");
      setAadhaarOtp("");
      const matchCheck = checkAadhaarMobileMatch(effectivePhone, linkedMobile);
      const unsaltedMatched = linkedHash
        ? await matchesUnsaltedMobileHash(effectivePhone, linkedHash)
        : false;
      setHashMatched(unsaltedMatched);
      if (matchCheck.status === "mismatch") {
        setAadhaarStatus("");
        setAadhaarError(
          tr(
            `Mobile number mismatch! Aadhaar belongs to ${matchCheck.maskedDisplay} (ending in ${matchCheck.expectedSuffix}). Enter the registered mobile number to continue.`,
            `मोबाइल क्रमांक जुळत नाही! हे आधार ${matchCheck.maskedDisplay} (शेवटचे अंक ${matchCheck.expectedSuffix}) ला जोडलेले आहे. नोंदणीकृत मोबाइल टाका.`,
          ),
        );
      } else if (matchCheck.status === "matched" || unsaltedMatched) {
        setAadhaarStatus(
          res.redZoneMatched.length > 0
            ? tr(
                `Aadhaar & Mobile Verified · Red-Zone Alert: ${res.redZoneMatched.join(", ")}`,
                `आधार व मोबाइल जुळले · रेड-झोन आढळले: ${res.redZoneMatched.join(", ")}`,
              )
            : tr(
                "Aadhaar & registered mobile verified — ready to save!",
                "आधार व नोंदणीकृत मोबाइल पडताळणी पूर्ण — आता जतन करा!",
              ),
        );
      } else {
        setAadhaarStatus(
          tr(
            "Aadhaar details fetched. Confirm below that the customer received the UIDAI OTP on the entered mobile number.",
            "आधार माहिती भरली आहे. ग्राहकाच्या टाकलेल्या नंबरवरच UIDAI OTP आला असल्याची खात्री खाली करा.",
          ),
        );
      }
    } catch (err) {
      setAadhaarError((err as Error).message);
    } finally {
      setAadhaarBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setSubmitError(
        tr(
          "Enter a valid 10-digit borrower mobile number.",
          "वैध १० अंकी ग्राहक मोबाइल क्रमांक टाका.",
        ),
      );
      return;
    }
    if (isMobileMismatch) {
      setSubmitError(
        tr(
          `Mobile mismatch: entered number (${cleanPhone}) does not match Aadhaar-linked mobile (${mobileMatch.maskedDisplay}). Update mobile number to continue.`,
          `मोबाइल जुळत नाही: टाकलेला नंबर (${cleanPhone}) आधारवरील नंबरशी (${mobileMatch.maskedDisplay}) जुळत नाही. पुढे जाण्यासाठी नोंदणीकृत मोबाइल टाका.`,
        ),
      );
      return;
    }
    if (isMobileMaskedUnverified && !confirmMaskedMobile) {
      setSubmitError(
        tr(
          "Confirm that the customer actually received the Aadhaar OTP on the entered 10-digit mobile number.",
          "टाकलेल्या १० अंकी मोबाइलवरच आधार OTP आल्याची खात्री चेकबॉक्सद्वारे करा.",
        ),
      );
      return;
    }
    const aadhaarMasked = maskAadhaarDigits(aadhaar);
    if (!aadhaarMasked) {
      setSubmitError(
        tr(
          "Enter the 12-digit (or last 4 digits) Aadhaar number.",
          "१२ अंकी किंवा शेवटचे ४ आधार अंक टाका.",
        ),
      );
      return;
    }
    const cleanPan = pan.trim().toUpperCase();
    if (cleanPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      setSubmitError(
        tr(
          "PAN format looks invalid (use ABCDE1234F or leave blank).",
          "पॅन फॉरमॅट चुकीचा आहे (ABCDE1234F वापरा किंवा रिकामा ठेवा).",
        ),
      );
      return;
    }
    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80 || !trimmedAddress) {
      setSubmitError(
        tr(
          "Verify Aadhaar OTP above and ensure borrower name is 2–80 characters.",
          "आधार OTP पडताळा आणि ग्राहकाचे नाव २ ते ८० अक्षरांमध्ये असल्याची खात्री करा.",
        ),
      );
      return;
    }

    const refs: CustomerReference[] = [
      ...(famName.trim() && famPhone.trim()
        ? [{ name: famName.trim(), phone: famPhone.trim(), relation: "Family" }]
        : []),
      ...(ref1Name.trim() && ref1Phone.trim()
        ? [{ name: ref1Name.trim(), phone: ref1Phone.trim(), relation: "Friend 1" }]
        : []),
      ...(ref2Name.trim() && ref2Phone.trim()
        ? [{ name: ref2Name.trim(), phone: ref2Phone.trim(), relation: "Friend 2" }]
        : []),
    ];

    const ok = await onRegisterWalkIn({
      phoneTenDigits: cleanPhone,
      name,
      address,
      village,
      aadhaarMasked,
      pan: cleanPan,
      dob,
      gender,
      caste,
      loanPurpose: purpose,
      cibilScore: cibil ? Number(cibil) : undefined,
      redZoneFlagged: isRedZoneBlocked,
      kycStatus: isRedZoneBlocked ? "rejected" : "verified",
      kycRemarks: isRedZoneBlocked
        ? `Auto-rejected: Blocked Red-Zone (${matchedRedZones.join(", ")})`
        : aadhaarVerified
          ? "QuickEKYC Aadhaar OTP verified walk-in onboarding"
          : "Walk-in KYC verified by staff",
      kycDocs: Object.keys(docs).length ? docs : undefined,
      references: refs,
    });

    if (ok) {
      onSaved();
    }
  }

  return (
    <div className="animate-fade-up space-y-6">
      {/* Top Hero Banner + Breadcrumb */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0a1f38] via-[#0d334d] to-[#064e3b] p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <ArrowLeft size={14} />
              {tr("Back to Customers", "ग्राहक यादीकडे परत")}
            </button>
            <h2 className="pt-1 text-2xl font-extrabold tracking-tight">
              {tr("Walk-In Customer Registration", "नवीन ग्राहक शाखा नोंदणी")}
            </h2>
            <p className="text-xs text-emerald-100/90">
              {tr(
                "Verify Aadhaar OTP once — Name, DOB, Gender, Address, Photo & Red-Zone check auto-fill automatically.",
                "फक्त आधार OTP पडताळा — नाव, जन्मतारीख, लिंग, पत्ता, फोटो व रेड-झोन तपासणी आपोआप भरली जाते.",
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                kycReady
                  ? "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/40"
                  : "bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/40"
              }`}
            >
              <ShieldCheck size={14} />
              {kycReady
                ? aadhaarMeta?.mode === "sandbox"
                  ? tr("QuickEKYC Sandbox (OTP 123456)", "QuickEKYC सँडबॉक्स (OTP 123456)")
                  : `${tr("QuickEKYC Live", "QuickEKYC लाइव्ह")} (${aadhaarMeta?.primaryPreview})`
                : tr("QuickEKYC Setup Required", "QuickEKYC सेटअप आवश्यक")}
            </span>
            {currentRole === "super_admin" ? (
              <button
                type="button"
                onClick={() => setShowKeySetup((v) => !v)}
                className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                {showKeySetup
                  ? tr("Cancel Edit", "रद्द करा")
                  : kycReady
                    ? tr("Edit API Key", "API की बदला")
                    : tr("Add API Key", "API की जोडा")}
              </button>
            ) : null}
          </div>
        </div>

        {/* 3-Step Visual Bar */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div
            className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
              phoneReady && aadhaar.length >= 12
                ? "bg-emerald-500/25 text-white ring-1 ring-emerald-300/40"
                : "bg-white/10 text-white/85"
            }`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-400 text-[11px] font-extrabold text-slate-950">
              1
            </span>
            {tr("Mobile + Aadhaar OTP", "मोबाइल + आधार OTP")}
          </div>
          <div
            className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
              aadhaarVerified || identityReady
                ? "bg-emerald-500/25 text-white ring-1 ring-emerald-300/40"
                : "bg-white/10 text-white/75"
            }`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/20 text-[11px] font-extrabold">
              2
            </span>
            {tr("Auto-Filled Identity & Zone Check", "आपोआप माहिती व झोन तपासणी")}
          </div>
          <div
            className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
              phoneReady && identityReady
                ? "bg-emerald-500/25 text-white ring-1 ring-emerald-300/40"
                : "bg-white/10 text-white/75"
            }`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/20 text-[11px] font-extrabold">
              3
            </span>
            {tr("1-Click Complete & Save", "१-क्लिक नोंदणी जतन करा")}
          </div>
        </div>
      </div>

      {/* Inline QuickEKYC Setup when missing */}
      {needsKeyPrompt ? (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-amber-100 p-2 text-amber-800">
                <KeyRound size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  {tr(
                    "Connect QuickEKYC Aadhaar API Key (Saved Securely in Firebase)",
                    "QuickEKYC आधार API की जोडा (फायरबेसवर सुरक्षित जतन होते)",
                  )}
                </h3>
                <p className="mt-0.5 text-xs text-amber-900/80">
                  {currentRole === "super_admin"
                    ? tr(
                        "Paste your QuickEKYC API key below to enable live Aadhaar OTP auto-fill immediately, or test using Sandbox (OTP 123456).",
                        "लाइव्ह आधार OTP साठी खाली QuickEKYC API की पेस्ट करून जतन करा किंवा सँडबॉक्स (OTP 123456) वापरा.",
                      )
                    : tr(
                        "Ask your Super Admin partner to save the QuickEKYC API key in Settings -> API Integrations Vault.",
                        "कृपया सुपर अॅडमिन भागीदारांना Settings मध्ये QuickEKYC की जतन करण्यास सांगा.",
                      )}
                </p>
              </div>
            </div>
          </div>

          {currentRole === "super_admin" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <input
                type="password"
                placeholder={tr(
                  "Paste QuickEKYC API Key (e.g. 1d361d1c-...)",
                  "QuickEKYC API की पेस्ट करा",
                )}
                value={quickKeyInput}
                onChange={(e) => setQuickKeyInput(e.target.value)}
                className="min-w-64 flex-1 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
              <button
                type="button"
                disabled={keyBusy}
                onClick={() => void handleSaveQuickKey("live")}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-50"
              >
                {keyBusy
                  ? tr("Saving…", "जतन होत आहे…")
                  : kycReady
                    ? tr("Update QuickEKYC Key", "QuickEKYC की अपडेट करा")
                    : tr("Save QuickEKYC Key & Use Live", "की जतन करा व लाइव्ह सुरू करा")}
              </button>
              <button
                type="button"
                disabled={keyBusy}
                onClick={() => void handleSaveQuickKey("sandbox")}
                className="rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                {tr("Use Sandbox (OTP 123456)", "सँडबॉक्स वापरा (OTP 123456)")}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN: Aadhaar OTP + Auto-Filled Identity Profile */}
        <div className="space-y-6 xl:col-span-7">
          {/* Step 1: Mobile & Aadhaar OTP */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-teal-700">
                  <Phone size={16} />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {tr(
                      "Step 1 · Borrower Mobile & Aadhaar OTP",
                      "टप्पा १ · ग्राहक मोबाइल व आधार OTP पडताळणी",
                    )}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {tr(
                      "Enter mobile number and verify 12-digit Aadhaar OTP to auto-fill all details.",
                      "मोबाइल क्रमांक टाकून १२ अंकी आधार OTP पडताळा — बाकी सर्व माहिती आपोआप भरेल.",
                    )}
                  </p>
                </div>
              </div>
              {aadhaarVerified ? (
                isMobileMismatch ? (
                  <Badge tone="danger">
                    {tr("Mobile Mismatch", "मोबाइल जुळत नाही")}
                  </Badge>
                ) : isMobileMatchConfirmed ? (
                  <Badge tone="success">
                    {tr("Aadhaar + Mobile Verified", "आधार व मोबाइल पडताळलेले")}
                  </Badge>
                ) : (
                  <Badge tone="warning">
                    {tr("Confirm Linked SIM", "मोबाइल खात्री करा")}
                  </Badge>
                )
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {tr("12-Digit Aadhaar Number *", "१२ अंकी आधार क्रमांक *")}
                  <div className="mt-1.5 flex gap-2">
                    <input
                      required
                      type="text"
                      maxLength={12}
                      value={aadhaar}
                      onChange={(e) => {
                        setAadhaar(
                          e.target.value.replace(/\D/g, "").slice(0, 12),
                        );
                        setAadhaarRefId("");
                        setAadhaarOtp("");
                        setAadhaarStatus("");
                        setAadhaarError("");
                        setAadhaarVerified(false);
                        setAadhaarLinkedMobile("");
                        setAadhaarMobileHash("");
                        setHashMatched(false);
                        setConfirmMaskedMobile(false);
                      }}
                      placeholder="123456789012"
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium tracking-wide text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={aadhaarBusy || aadhaar.length !== 12}
                      onClick={() => void handleSendAadhaarOtp()}
                      className="shrink-0 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
                    >
                      {aadhaarBusy
                        ? tr("Sending…", "पाठवत आहे…")
                        : tr("Send OTP", "OTP पाठवा")}
                    </button>
                  </div>
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                {tr(
                  "Aadhaar-Registered 10-Digit Mobile *",
                  "आधारशी जोडलेला १० अंकी मोबाइल *",
                )}
                <input
                  required
                  type="tel"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/\D/g, "").slice(0, 10));
                    setAadhaarError("");
                    setHashMatched(false);
                  }}
                  placeholder="9876543210"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>
            </div>

            {aadhaarRefId ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-teal-200 bg-emerald-50/70 p-4">
                <div className="min-w-44 flex-1">
                  <div className="mb-1 text-xs font-bold text-teal-950">
                    {tr(
                      "Enter 6-Digit Aadhaar OTP sent to customer's Aadhaar-linked mobile",
                      "ग्राहकाच्या आधार-लिंक्ड मोबाइलवर आलेला ६ अंकी OTP टाका",
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={6}
                    value={aadhaarOtp}
                    onChange={(e) =>
                      setAadhaarOtp(
                        e.target.value.replace(/\D/g, "").slice(0, 6),
                      )
                    }
                    placeholder={tr("Enter 6-digit OTP", "६ अंकी OTP टाका")}
                    className="w-48 rounded-xl border border-teal-300 bg-white px-3.5 py-2 text-center text-base font-bold tracking-[0.25em] text-slate-900 placeholder:text-xs placeholder:font-normal placeholder:tracking-normal focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={aadhaarBusy || aadhaarOtp.length !== 6}
                  onClick={() => void handleVerifyAadhaarOtp()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
                >
                  <BadgeCheck size={16} />
                  {tr("Verify & Auto-Fill", "पडताळणी करून भरा")}
                </button>
              </div>
            ) : null}

            <p className="mt-2.5 text-[11px] text-slate-500">
              {tr(
                "Note: UIDAI sends Aadhaar OTP only to the mobile number linked to that Aadhaar card. After OTP verification, we cross-check your entered 10-digit mobile against Aadhaar's linked number.",
                "टीप: UIDAI आधार OTP फक्त आधारशी जोडलेल्या मोबाइलवर पाठवते. OTP पडताळणीनंतर टाकलेला नंबर आधार नंबरशी जुळतो का ते तपासले जाते.",
              )}
            </p>

            {aadhaarVerified && isMobileMismatch ? (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-900"
              >
                {tr(
                  `Mobile Mismatch! Entered ${phone || "number"} does not match Aadhaar-linked mobile ${mobileMatch.maskedDisplay} (must end in ${mobileMatch.expectedSuffix}).`,
                  `मोबाइल क्रमांक जुळत नाही! टाकलेला नंबर (${phone || "—"}) आधार-लिंक्ड मोबाइल ${mobileMatch.maskedDisplay} (शेवटी ${mobileMatch.expectedSuffix}) शी जुळत नाही.`,
                )}
              </div>
            ) : aadhaarVerified && isMobileMatchConfirmed ? (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
                {tr(
                  `Registered Mobile Verified ✓ (${mobileMatch.maskedDisplay || "Hash Matched"})`,
                  `नोंदणीकृत मोबाइल जुळला ✓ (${mobileMatch.maskedDisplay || "हॅश पडताळलेले"})`,
                )}
              </div>
            ) : isMobileMaskedUnverified ? (
              <div className="mt-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <div className="font-semibold">
                  {tr(
                    `UIDAI / QuickEKYC masked the phone digits (${aadhaarLinkedMobile || "encrypted hash only"}). Verify that the borrower received the UIDAI OTP SMS on ${phone || "this number"}.`,
                    `UIDAI ने आधारवरील मोबाइल क्रमांक लपवला आहे. ग्राहकाच्या ${phone || "याच"} नंबरवर आधार OTP SMS आला असल्याची खात्री करा.`,
                  )}
                </div>
                <label className="flex cursor-pointer items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={confirmMaskedMobile}
                    onChange={(e) => setConfirmMaskedMobile(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-500 text-teal-700"
                  />
                  {tr(
                    `Yes — borrower received UIDAI OTP on entered mobile (${phone || "10-digit number"})`,
                    `होय — ग्राहकाच्या याच मोबाइलवर (${phone || "—"}) UIDAI OTP प्राप्त झाला आहे`,
                  )}
                </label>
              </div>
            ) : null}

            {aadhaarError ? (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
              >
                {aadhaarError}
              </div>
            ) : null}
            {aadhaarStatus && !aadhaarError ? (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
                {aadhaarStatus}
              </div>
            ) : null}
          </section>

          {/* Step 2: Auto-Filled Identity & Red-Zone Clearance */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-teal-700">
                  <UserCheck size={16} />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {tr(
                      "Step 2 · Auto-Filled Aadhaar Profile",
                      "टप्पा २ · आधारवरून आपोआप भरलेली माहिती",
                    )}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {aadhaarVerified
                      ? tr(
                          "Fetched automatically from QuickEKYC — no manual entry needed.",
                          "QuickEKYC मधून आपोआप भरलेली माहिती — हाताने भरण्याची गरज नाही.",
                        )
                      : tr(
                          "Auto-fills automatically once Aadhaar OTP is verified (or edit manually below).",
                          "आधार OTP पडताळल्यावर आपोआप भरेल (किंवा खाली स्वतः संपादित करा).",
                        )}
                  </p>
                </div>
              </div>

              {aadhaarVerified ? (
                <button
                  type="button"
                  onClick={() => setEditAutoFilled((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Edit3 size={13} />
                  {editAutoFilled
                    ? tr("Done Editing", "संपादन पूर्ण")
                    : tr("Edit Details", "बदल करा")}
                </button>
              ) : null}
            </div>

            {isRedZoneBlocked ? (
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900">
                <ShieldAlert size={18} className="mt-0.5 shrink-0 text-rose-600" />
                <div>
                  <div className="font-bold">
                    {tr(
                      `RED-ZONE AUTO-REJECT (${matchedRedZones.join(", ")})`,
                      `रेड-झोन स्वयं-नाकारले (${matchedRedZones.join(", ")})`,
                    )}
                  </div>
                  <div className="mt-0.5">
                    {tr(
                      "This borrower resides in a restricted zone and cannot be approved for a loan.",
                      "हा पत्ता प्रतिबंधित क्षेत्रात आहे; या ग्राहकास कर्ज मंजूर करता येणार नाही.",
                    )}
                  </div>
                </div>
              </div>
            ) : identityReady ? (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
                <CheckCircle2 size={15} className="text-emerald-700" />
                <MapPin size={14} className="text-emerald-700" />
                {tr(
                  "Address cleared Red-Zone check — eligible for instant disbursement",
                  "पत्ता रेड-झोन तपासणीत सुरक्षित आहे — तात्काळ कर्जासाठी पात्र",
                )}
              </div>
            ) : null}

            {/* Verified Summary Card */}
            {aadhaarVerified && !editAutoFilled ? (
              <div className="flex flex-wrap items-start gap-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-slate-50 to-emerald-50/40 p-4">
                {aadhaarPhoto ? (
                  <img
                    src={aadhaarPhoto}
                    alt={name || "Aadhaar photo"}
                    className="h-24 w-20 shrink-0 rounded-xl border border-slate-200 object-cover shadow-xs"
                  />
                ) : (
                  <div className="grid h-24 w-20 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-teal-700">
                    <UserCheck size={28} />
                  </div>
                )}
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr("Full Name", "पूर्ण नाव")}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {name}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr("Aadhaar / DOB / Gender", "आधार / जन्मतारीख / लिंग")}
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-800">
                      {maskAadhaarDigits(aadhaar)} · {dob || "—"} ·{" "}
                      {trGender(gender, lang)}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr("Verified Aadhaar Address", "आधारवरील पूर्ण पत्ता")}
                    </div>
                    <div className="mt-0.5 font-medium text-slate-800">
                      {address}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr("Village / City", "गाव / शहर")}
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-800">
                      {village || "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {tr("Aadhaar Linked Mobile", "आधार जोडलेला मोबाइल")}
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-800">
                      {aadhaarLinkedMobile || tr("Masked by UIDAI", "UIDAI ने लपवलेला")}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  {tr("Full Name *", "पूर्ण नाव *")}
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={tr(
                      "Auto-filled from Aadhaar OTP",
                      "आधार OTP द्वारे आपोआप भरते",
                    )}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  {tr("Full Address *", "पूर्ण पत्ता *")}
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={tr(
                      "Auto-filled from Aadhaar OTP",
                      "आधार OTP द्वारे आपोआप भरते",
                    )}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  {tr("Village / City", "गाव / शहर")}
                  <input
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder={tr("Area / Village", "गाव / परिसर")}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    {tr("DOB", "जन्मतारीख")}
                    <input
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      placeholder="YYYY-MM-DD"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    {tr("Gender", "लिंग")}
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"
                    >
                      <option value="Male">{trGender("Male", lang)}</option>
                      <option value="Female">{trGender("Female", lang)}</option>
                      <option value="Other">{trGender("Other", lang)}</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Optional Details, Scans, References & Save */}
        <div className="space-y-6 xl:col-span-5">
          {/* Optional KYC & Loan Purpose */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <h3 className="mb-3 text-base font-bold text-slate-900">
              {tr(
                "Loan Profile & Optional Details",
                "कर्ज हेतू व ऐच्छिक माहिती",
              )}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                {tr("Loan Purpose", "कर्जाचा हेतू")}
                <select
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"
                >
                  {LOAN_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {trPurpose(p, lang)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {tr("PAN Number (optional)", "पॅन क्रमांक (ऐच्छिक)")}
                <input
                  maxLength={10}
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {tr("Caste / Category (optional)", "जात / प्रवर्ग (ऐच्छिक)")}
                <input
                  value={caste}
                  onChange={(e) => setCaste(e.target.value)}
                  placeholder={tr("e.g. Open / OBC", "उदा. खुला / ओबीसी")}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {tr("CIBIL Score (optional)", "सिबिल स्कोअर (ऐच्छिक)")}
                <input
                  type="number"
                  min="300"
                  max="900"
                  value={cibil}
                  onChange={(e) => setCibil(e.target.value)}
                  placeholder="740"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
            </div>

            {/* Optional Document Photos */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
              <div className="mb-2 flex items-center gap-1.5 font-bold text-slate-700">
                <Upload size={14} className="text-teal-700" />
                {tr(
                  "Document Photos (optional · Aadhaar photo auto-attached)",
                  "कागदपत्रे फोटो (ऐच्छिक · आधार फोटो आपोआप जोडला जातो)",
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(["aadhaarFront", "aadhaarBack", "pan", "selfie"] as const).map(
                  (key) => {
                    const label = trDocLabel(key, lang);
                    if (key === "selfie") {
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => void openCamera("user", "selfie")}
                          className={`cursor-pointer rounded-xl border px-2.5 py-2 text-center font-semibold transition ${
                            docs[key] || docs.livePhoto
                              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                              : "border-slate-300 bg-white text-slate-700 hover:border-teal-600"
                          }`}
                        >
                          {docs[key] || docs.livePhoto ? `✓ ${label}` : label}
                        </button>
                      );
                    }
                    return (
                      <div
                        key={key}
                        className={`rounded-xl border px-2.5 py-2 text-center transition ${
                          docs[key]
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                            : "border-slate-300 bg-white text-slate-700"
                        }`}
                      >
                        <div className="mb-1.5 font-semibold">
                          {docs[key] ? `✓ ${label}` : label}
                        </div>
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openCamera("environment", key)}
                            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800"
                          >
                            <Camera size={12} />
                            {tr("Camera", "कॅमेरा")}
                          </button>
                          <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800">
                            <Upload size={12} />
                            {tr("Upload", "अपलोड")}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (ev) => {
                                const file = ev.target.files?.[0];
                                if (!file) return;
                                try {
                                  const dataUrl = await compressFileToDataUrl(file);
                                  setDocs((prev) => ({ ...prev, [key]: dataUrl }));
                                  setSubmitError("");
                                } catch {
                                  setSubmitError(
                                    tr(
                                      "Could not process this image file. Select a valid JPG/PNG photo.",
                                      "ही प्रतिमा फाइल वाचता आली नाही. कृपया वैध JPG/PNG फोटो निवडा.",
                                    ),
                                  );
                                }
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            </div>

            {cameraOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
                <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Camera size={16} className="text-teal-700" />
                      {cameraTarget === "selfie"
                        ? tr("Capture Live Photo", "थेट फोटो काढा")
                        : trDocLabel(cameraTarget, lang)}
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
                          <div
                            className={`border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.25)] ${
                              cameraTarget === "selfie"
                                ? "h-44 w-36 rounded-full"
                                : "h-44 w-72 rounded-xl"
                            }`}
                          />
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
                            onChange={async (ev) => {
                              const file = ev.target.files?.[0];
                              if (!file) return;
                              try {
                                const dataUrl = await compressFileToDataUrl(file);
                                setDocs((prev) => ({ ...prev, [cameraTarget]: dataUrl }));
                                setSubmitError("");
                                closeCamera();
                              } catch {
                                setCameraError(
                                  tr(
                                    "Could not process this image file. Select a valid JPG/PNG photo.",
                                    "ही प्रतिमा फाइल वाचता आली नाही. कृपया वैध JPG/PNG फोटो निवडा.",
                                  ),
                                );
                              }
                            }}
                          />
                        </label>
                      ) : (
                        <button
                          type="button"
                          onClick={captureLivePhoto}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <Camera size={14} />
                          {tr("Capture Photo", "फोटो काढा")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Optional Reference Contacts */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Users size={16} className="text-teal-700" />
              <h3 className="text-base font-bold text-slate-900">
                {tr("References (Optional)", "संदर्भ व्यक्ती (ऐच्छिक)")}
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                placeholder={tr("Family member name", "कुटुंबातील नाव")}
                value={famName}
                onChange={(e) => setFamName(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder={tr("Family mobile", "कुटुंब मोबाइल")}
                value={famPhone}
                onChange={(e) => setFamPhone(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder={tr("Friend 1 name", "मित्र १ नाव")}
                value={ref1Name}
                onChange={(e) => setRef1Name(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder={tr("Friend 1 mobile", "मित्र १ मोबाइल")}
                value={ref1Phone}
                onChange={(e) => setRef1Phone(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder={tr("Friend 2 name", "मित्र २ नाव")}
                value={ref2Name}
                onChange={(e) => setRef2Name(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder={tr("Friend 2 mobile", "मित्र २ मोबाइल")}
                value={ref2Phone}
                onChange={(e) => setRef2Phone(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </section>

          {/* Submit Action Card */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
            {submitError ? (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
              >
                {submitError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={onBack}
                className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {tr("Cancel", "रद्द करा")}
              </button>
              <button
                type="submit"
                disabled={
                  busy ||
                  isMobileMismatch ||
                  (isMobileMaskedUnverified && !confirmMaskedMobile)
                }
                className={`flex-1 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition disabled:opacity-60 ${
                  isRedZoneBlocked
                    ? "bg-rose-700 hover:bg-rose-800"
                    : "bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800"
                }`}
              >
                {busy
                  ? tr("Saving…", "जतन होत आहे…")
                  : isRedZoneBlocked
                    ? tr("Save as Red-Zone Rejected", "रेड-झोन नाकारलेला म्हणून जतन करा")
                    : tr(
                        "Complete & Save Customer",
                        "ग्राहक नोंदणी पूर्ण व जतन करा",
                      )}
              </button>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
