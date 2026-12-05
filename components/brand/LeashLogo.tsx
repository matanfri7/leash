export default function LeashLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="#11151C" />
      <rect x="1" y="1" width="30" height="30" rx="7" stroke="#2A3340" strokeWidth="1" />
      {/* leash loop */}
      <path
        d="M10 12c0-3.2 2.4-5.5 6-5.5S22 8.8 22 12c0 2.4-1.2 3.8-3.2 5.1L16 19.5l-2.8-2.4C11.2 15.8 10 14.4 10 12Z"
        stroke="#3DDC97"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M16 19.5V24.5" stroke="#3DDC97" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="26" r="1.6" fill="#5B8DEF" />
    </svg>
  );
}
