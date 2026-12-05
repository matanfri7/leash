"use client";

/** Real favicon-based brand marks with SVG fallbacks. */

import { useState } from "react";

const DOMAIN: Record<string, string> = {
  "meta-ads": "meta.com",
  "instagram-ads": "instagram.com",
  "linkedin-ads": "linkedin.com",
  "google-ads": "ads.google.com",
  hubspot: "hubspot.com",
  greenhouse: "greenhouse.io",
  workday: "workday.com",
  billcom: "bill.com",
  concur: "concur.com",
  expedia: "expedia.com",
  aws: "aws.amazon.com",
  "notion-saas": "notion.so",
  claude: "claude.ai",
  chatgpt: "openai.com",
  grok: "x.ai",
  muse: "meta.com",
  gmail: "gmail.com",
  outlook: "outlook.com",
  slack: "slack.com",
  stripe: "stripe.com",
  ramp: "ramp.com",
  netsuite: "netsuite.com",
  quickbooks: "quickbooks.intuit.com",
  notion: "notion.so",
};

function faviconUrl(domain: string, size: number) {
  const sz = size <= 16 ? 32 : size <= 32 ? 64 : 128;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${sz}`;
}

export function BrandIcon({
  kind,
  size = 28,
  className = "",
}: {
  kind: string;
  size?: number;
  className?: string;
}) {
  const domain = DOMAIN[kind] ?? `${kind}.com`;
  const [failed, setFailed] = useState(false);
  const s = size;
  const r = Math.max(6, Math.round(s * 0.28));

  if (failed) {
    return (
      <span
        className={`inline-grid place-items-center bg-[var(--leash-canvas)] text-[10px] font-bold uppercase text-[var(--leash-navy)] ${className}`}
        style={{ width: s, height: s, borderRadius: r }}
        aria-hidden
      >
        {kind.slice(0, 2)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={faviconUrl(domain, s)}
      alt=""
      width={s}
      height={s}
      className={`bg-white object-contain ${className}`}
      style={{ width: s, height: s, borderRadius: r }}
      onError={() => setFailed(true)}
    />
  );
}
