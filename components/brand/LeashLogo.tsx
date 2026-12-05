export default function LeashLogo({ size = 28, wordmark = false }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden className="shrink-0">
        <rect width="32" height="32" rx="9" fill="#142653" />
        <path
          d="M10 12.2c0-3 2.3-5.2 6-5.2s6 2.2 6 5.2c0 2.2-1.1 3.5-3 4.8L16 19.2l-3-2.2c-1.9-1.3-3-2.6-3-4.8Z"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M16 19.2V24" stroke="#1f45e6" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="16" cy="25.5" r="1.7" fill="#1f45e6" />
      </svg>
      {wordmark && <span className="text-[15px] font-bold tracking-tight text-[var(--leash-navy)]">Leash</span>}
    </span>
  );
}
