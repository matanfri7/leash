/** Compact brand-colored marks for connector cards (demo UI). */

import type { ConnectorKind } from "@/lib/demo/fleet";
import { ChannelLogo } from "./ChannelLogos";

export function ServiceLogo({ kind, size = 28 }: { kind: ConnectorKind; size?: number }) {
  const s = size;
  if (kind === "meta-ads" || kind === "instagram-ads" || kind === "google-ads" || kind === "linkedin-ads") {
    return <ChannelLogo kind={kind} size={s} />;
  }
  switch (kind) {
    case "claude":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#D4A27F" />
          <path d="M16 7l7 18h-3.2l-1.4-3.6h-6.8L10.2 25H7L16 7zm0 6.2l-2.3 6h4.6L16 13.2z" fill="#1F1A17" />
        </svg>
      );
    case "chatgpt":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#10A37F" />
          <path
            d="M16.2 6.5c1.6 0 3 .7 4 1.8a5.2 5.2 0 0 1 3.6 5 5.1 5.1 0 0 1-1.2 3.3 5.2 5.2 0 0 1 .2 5.6 5.2 5.2 0 0 1-4.8 2.7c-.7 0-1.4-.1-2-.4a5.2 5.2 0 0 1-6.1-1.5 5.2 5.2 0 0 1-3.5-5 5.1 5.1 0 0 1 1.3-3.3 5.2 5.2 0 0 1-.3-5.6A5.2 5.2 0 0 1 11.4 6c.7 0 1.4.1 2 .4a5.1 5.1 0 0 1 2.8.1z"
            fill="#fff"
            opacity=".95"
          />
        </svg>
      );
    case "grok":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#111" />
          <path d="M9 22V10h5.5c3 0 5 1.6 5 4.2 0 1.7-.8 3-2.2 3.7L22 22h-3.4l-3.8-4.2H12.5V22H9zm3.5-7.2h1.8c1.2 0 1.9-.6 1.9-1.5s-.7-1.5-1.9-1.5h-1.8v3z" fill="#fff" />
        </svg>
      );
    case "muse":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#0B1F3A" />
          <circle cx="16" cy="14" r="5.5" fill="none" stroke="#7DD3FC" strokeWidth="2" />
          <path d="M10 23c1.8-3 4-4.5 6-4.5S20.2 20 22 23" fill="none" stroke="#F0ABFC" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="14" r="2" fill="#F0ABFC" />
        </svg>
      );
    case "gmail":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#fff" stroke="#E4E8F0" />
          <path d="M7 10.5V22h4.2v-7.2L16 18.2l4.8-3.4V22H25V10.5L16 17 7 10.5z" fill="#EA4335" />
          <path d="M7 10.5L16 17l9-6.5V9H7v1.5z" fill="#C5221F" />
        </svg>
      );
    case "outlook":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#0F6CBD" />
          <rect x="14" y="9" width="11" height="14" rx="1.5" fill="#28A8EA" />
          <circle cx="12" cy="16" r="5.5" fill="#fff" />
          <circle cx="12" cy="16" r="3.2" fill="#0F6CBD" />
        </svg>
      );
    case "slack":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#fff" stroke="#E4E8F0" />
          <rect x="13" y="6" width="3.2" height="9" rx="1.6" fill="#E01E5A" />
          <rect x="13" y="17" width="3.2" height="9" rx="1.6" fill="#2EB67D" />
          <rect x="6" y="13" width="9" height="3.2" rx="1.6" fill="#36C5F0" />
          <rect x="17" y="13" width="9" height="3.2" rx="1.6" fill="#ECB22E" />
        </svg>
      );
    case "stripe":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#635BFF" />
          <path
            d="M14.2 13.4c0-.8.7-1.1 1.8-1.1 1.6 0 3.6.5 5.2 1.4V9.8A12 12 0 0 0 15.8 9c-3.9 0-6.5 2-6.5 5.4 0 5.3 7.3 4.4 7.3 6.7 0 .9-.8 1.2-2 1.2-1.7 0-3.9-.7-5.6-1.7v3.9c1.8.8 3.7 1.2 5.6 1.2 4.1 0 6.9-2 6.9-5.4 0-5.7-7.3-4.7-7.3-6.9z"
            fill="#fff"
          />
        </svg>
      );
    case "ramp":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#E4FF54" />
          <path d="M9 22V10h6.2c3.2 0 5.2 1.7 5.2 4.4 0 2.8-2 4.5-5.2 4.5H13V22H9zm4-6.2h1.8c1.3 0 2.1-.6 2.1-1.6s-.8-1.6-2.1-1.6H13v3.2z" fill="#111" />
        </svg>
      );
    case "netsuite":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#1B2B4A" />
          <text x="16" y="20" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="700" fontFamily="system-ui">
            NS
          </text>
        </svg>
      );
    case "quickbooks":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#2CA01C" />
          <path d="M10 16a6 6 0 1 1 6 6h-2.2A6 6 0 0 1 10 16z" fill="#fff" />
          <circle cx="16" cy="16" r="2.2" fill="#2CA01C" />
        </svg>
      );
    case "notion":
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="#fff" stroke="#E4E8F0" />
          <path d="M10 8h9l5 4.5V24H13.5L10 20.5V8zm3 3v10.5l2 .8V11H13zm4.5 0v11H21v-8.2L17.5 11z" fill="#111" />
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
