import { Modal } from "./Modal";
import { useI18n } from "../lib/i18n";

interface ConfirmModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "primary" | "warning";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  title,
  description,
  confirmLabel,
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { tr } = useI18n();
  const buttonStyle =
    tone === "warning"
      ? "bg-amber-600 hover:bg-amber-700 text-white"
      : "bg-teal-700 hover:bg-teal-800 text-white";

  return (
    <Modal title={title} onClose={onCancel} disabled={busy}>
      <p className="text-sm leading-relaxed text-slate-600">{description}</p>
      <div className="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {tr("Cancel", "रद्द करा")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${buttonStyle}`}
        >
          {busy ? tr("Saving…", "जतन होत आहे…") : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
