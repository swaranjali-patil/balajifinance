import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useI18n } from "../lib/i18n";

interface ModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  disabled?: boolean;
  children: ReactNode;
}

export function Modal({
  title,
  subtitle,
  onClose,
  disabled = false,
  children,
}: ModalProps) {
  const { tr } = useI18n();
  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={onClose}
            aria-label={tr("Close modal", "बंद करा")}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 disabled:opacity-50"
          >
            <X size={14} /> {tr("Close", "बंद करा")}
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
