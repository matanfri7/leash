/** Channel / merchant marks for department agents. */

import type { ChannelKind } from "@/lib/demo/fleet";

export function ChannelLogo({ kind, size = 28 }: { kind: ChannelKind; size?: number }) {
  const s = size;
  switch (kind) {
    case "meta-ads":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#0866FF" />
          <path
            d="M8.5 20.5c1.8-4.8 3.4-7.8 5.2-7.8 1.2 0 2 1.1 3.2 3.4l1.1 2.1c1.1 2.1 2 3.3 3.1 3.3 1.7 0 3.4-2.8 5.1-7.5"
            stroke="#fff"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "instagram-ads":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <defs>
            <linearGradient id="ig" x1="0" y1="32" x2="32" y2="0">
              <stop stopColor="#F58529" />
              <stop offset="0.5" stopColor="#DD2A7B" />
              <stop offset="1" stopColor="#8134AF" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="8" fill="url(#ig)" />
          <rect x="9" y="9" width="14" height="14" rx="4" stroke="#fff" strokeWidth="2" fill="none" />
          <circle cx="16" cy="16" r="3.5" stroke="#fff" strokeWidth="2" fill="none" />
          <circle cx="20.5" cy="11.5" r="1.2" fill="#fff" />
        </svg>
      );
    case "linkedin-ads":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#0A66C2" />
          <path d="M9 13h3.2v10H9V13zm1.6-5.2a1.85 1.85 0 110 3.7 1.85 1.85 0 010-3.7zM14.5 13H17.5v1.4h.05c.42-.8 1.45-1.65 3-1.65 3.2 0 3.8 2.1 3.8 4.85V23H21.2v-5.1c0-1.2-.02-2.75-1.68-2.75-1.68 0-1.94 1.31-1.94 2.66V23H14.5V13z" fill="#fff" />
        </svg>
      );
    case "google-ads":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#fff" stroke="#E4E8F0" />
          <circle cx="11" cy="18" r="5" fill="#FBBC04" />
          <circle cx="18" cy="12" r="5" fill="#4285F4" />
          <circle cx="22" cy="20" r="4.2" fill="#34A853" />
        </svg>
      );
    case "greenhouse":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#24A47B" />
          <path d="M16 7c-3.5 4-5.5 7.2-5.5 10.2A5.5 5.5 0 0016 22.7a5.5 5.5 0 005.5-5.5C21.5 14.2 19.5 11 16 7z" fill="#fff" />
        </svg>
      );
    case "workday":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#F68D2E" />
          <path d="M8 20.5L12.2 10h3.1l2.7 7.2L20.6 10H24L18.5 23h-3.2L12.6 15 9.8 23H8v-2.5z" fill="#fff" />
        </svg>
      );
    case "billcom":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#EE3524" />
          <text x="16" y="20" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="system-ui">
            bill
          </text>
        </svg>
      );
    case "concur":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#0B5CAB" />
          <circle cx="16" cy="16" r="7" fill="none" stroke="#fff" strokeWidth="2.2" />
          <path d="M16 10v6l4 2" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "expedia":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#FFC72C" />
          <path d="M8 17.5c2.5-5 5.5-7.5 8-7.5s5.5 2.5 8 7.5" stroke="#0C2340" strokeWidth="2.2" fill="none" />
          <circle cx="16" cy="19.5" r="2.2" fill="#0C2340" />
        </svg>
      );
    case "aws":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#232F3E" />
          <path d="M9 18.5c2.8 2.2 6.2 3.3 10.2 3.3 2.2 0 4.3-.4 6.3-1.2" stroke="#FF9900" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M11 12h3l2 6 2-6h3l-3.6 9h-2.8L11 12z" fill="#fff" />
        </svg>
      );
    case "notion-saas":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#fff" stroke="#E4E8F0" />
          <path d="M10 8h9l5 4.5V24H13.5L10 20.5V8zm3 3v10.5l2 .8V11H13zm4.5 0v11H21v-8.2L17.5 11z" fill="#111" />
        </svg>
      );
    case "hubspot":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#FF7A59" />
          <circle cx="16" cy="17" r="5" fill="#fff" />
          <circle cx="22" cy="10" r="2.2" fill="#fff" />
          <path d="M18.5 12.5l2.8-2" stroke="#fff" strokeWidth="1.6" />
        </svg>
      );
    default:
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#E8EDFF" />
        </svg>
      );
  }
}
