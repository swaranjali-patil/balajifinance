import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: ReactNode;
  icon: LucideIcon;
  featured?: boolean;
  onClick?: () => void;
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  featured = false,
  onClick,
}: StatCardProps) {
  function handleClick() {
    if (!onClick) return;
    if (window.getSelection()?.toString()) return;
    onClick();
  }

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick ? handleClick : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`@container relative flex h-full min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl p-4 shadow-sm transition-all duration-200 @[235px]:p-5 ${
        featured
          ? "bg-gradient-to-br from-[#064e3b] via-[#0f766e] to-[#0b2545] text-white shadow-emerald-950/15"
          : "border border-slate-200/80 bg-white/95 text-slate-800 backdrop-blur-xs"
      } ${
        onClick
          ? "cursor-pointer hover:-translate-y-1 hover:shadow-lg active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          : ""
      }`}
    >
      {featured ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full bg-amber-400/20 blur-2xl"
        />
      ) : null}

      <div className="relative flex items-start justify-between gap-2">
        <span
          className={`text-[11px] font-bold uppercase leading-snug tracking-wider @[220px]:text-xs ${
            featured ? "text-emerald-100" : "text-slate-500"
          }`}
        >
          {label}
        </span>
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
            featured
              ? "bg-white/15 text-amber-300"
              : "bg-emerald-50 text-emerald-700"
          }`}
        >
          <Icon size={17} />
        </span>
      </div>

      <div className="relative min-w-0">
        <div className="break-words text-xl font-extrabold leading-tight tracking-tight tabular-nums @[185px]:text-2xl @[245px]:text-[1.65rem] @[285px]:text-3xl">
          {value}
        </div>
        {hint ? (
          <div
            className={`mt-1.5 text-[11px] leading-relaxed @[220px]:text-xs ${
              featured ? "text-emerald-100/90" : "text-slate-500"
            }`}
          >
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}
