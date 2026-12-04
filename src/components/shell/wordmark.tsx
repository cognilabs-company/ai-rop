export function Wordmark() {
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden>
        <defs>
          <linearGradient id="wordmark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <g fill="url(#wordmark)">
          <rect x="6" y="26" width="7" height="12" rx="3.5" />
          <rect x="18" y="16" width="7" height="32" rx="3.5" />
          <rect x="30" y="8" width="7" height="48" rx="3.5" />
          <rect x="42" y="20" width="7" height="24" rx="3.5" />
          <rect x="54" y="28" width="6" height="8" rx="3" opacity="0.6" />
        </g>
      </svg>
      <span className="text-2xl font-semibold tracking-tight text-foreground">{"AI-rop"}</span>
    </div>
  );
}
