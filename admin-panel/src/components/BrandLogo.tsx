export function BrandLogo({ compact = false }: { compact?: boolean }) {
  const sizeClass = compact ? "h-10 w-10" : "h-12 w-12";

  return (
    <div className="flex items-center gap-3.5 text-white">
      <img
        src="/profile-logo.png"
        alt="KGN & Balaji Finance emblem"
        className={`${sizeClass} shrink-0 rounded-full bg-emerald-950/60 object-contain ring-2 ring-amber-400/65 shadow-sm`}
      />
      <div className="leading-none">
        <div className="flex items-baseline gap-1.5">
          <span className="text-lg font-extrabold tracking-wide text-white">
            KGN
          </span>
          <span className="text-xs font-bold text-teal-300">&amp;</span>
        </div>
        <div className="mt-0.5 text-lg font-extrabold tracking-wide text-white">
          BALAJI
        </div>
        <div className="mt-1 text-[10px] font-bold tracking-[0.22em] text-teal-300">
          FINANCE
        </div>
      </div>
    </div>
  );
}
