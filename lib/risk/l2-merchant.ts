import type { Agent, PayRequestBody, RegistryMerchant, Signal } from "../types";
import type { RiskConfig } from "./risk-config";

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Lowercase + homoglyph mapping. `1` is ambiguous (l or i), so return every variant. */
export function normalizeVariants(token: string): string[] {
  const t = token.toLowerCase().replace(/0/g, "o").replace(/3/g, "e").replace(/5/g, "s");
  // Multi-char homoglyphs (rn→m, vv→w) can also be legitimate letters, so try both forms.
  const bases = [t, t.replace(/rn/g, "m").replace(/vv/g, "w")];
  const variants = bases.flatMap((b) => (b.includes("1") ? [b.replace(/1/g, "l"), b.replace(/1/g, "i")] : [b]));
  return [...new Set(variants)];
}

export interface LookalikeHit {
  registryDomain: string;
  brand: string;
  token: string;
  distance: number;
}

/** Spec: first label → tokens on - and . → normalize → compare with registry brand tokens. */
export function detectLookalike(domain: string, registry: RegistryMerchant[]): LookalikeHit | null {
  const d = domain.toLowerCase();
  if (registry.some((r) => r._id === d)) return null;
  const firstLabel = d.split(".")[0];
  const tokens = firstLabel.split(/[-.]/).filter(Boolean);
  // Also try the label with hyphens removed so "harbor-grand" style brands compare whole.
  const candidates = [...tokens, tokens.join("")];
  for (const r of registry) {
    const brand = r.brand.toLowerCase();
    for (const tok of candidates) {
      for (const v of normalizeVariants(tok)) {
        if (v === brand) return { registryDomain: r._id, brand, token: tok, distance: 0 };
        if (brand.length >= 6) {
          const dist = levenshtein(v, brand);
          if (dist <= 2) return { registryDomain: r._id, brand, token: tok, distance: dist };
        }
      }
    }
  }
  return null;
}

export const RISKY_ITEM = /gift\s?-?card|prepaid|crypto|bitcoin|\bbtc\b|usdt|wire\s?transfer|money\s?order/i;

export function runL2(req: PayRequestBody, agent: Agent, registry: RegistryMerchant[], cfg: RiskConfig): Signal[] {
  const out: Signal[] = [];
  const P = cfg.points;
  const domain = req.merchant.domain.toLowerCase();
  const known = registry.some((r) => r._id === domain);

  if (!agent.history.some((h) => h.merchantDomain.toLowerCase() === domain)) {
    out.push({
      layer: "L2",
      code: "NEW_MERCHANT_FOR_AGENT",
      severity: "low",
      points: P.NEW_MERCHANT_FOR_AGENT,
      message: `${agent.name} has never paid ${domain} before.`,
    });
  }
  if (!known) {
    out.push({
      layer: "L2",
      code: "UNKNOWN_MERCHANT",
      severity: "medium",
      points: P.UNKNOWN_MERCHANT,
      message: `${domain} is not in the known-merchant registry.`,
    });
  }
  const look = detectLookalike(domain, registry);
  if (look) {
    out.push({
      layer: "L2",
      code: "LOOKALIKE_DOMAIN",
      severity: "high",
      points: P.LOOKALIKE_DOMAIN,
      message: `${domain} imitates the known merchant ${look.registryDomain} ("${look.token}" ≈ "${look.brand}").`,
      evidence: `${domain} vs ${look.registryDomain}`,
    });
  }
  req.cart.forEach((i, k) => {
    if (RISKY_ITEM.test(i.description) || (i.category && RISKY_ITEM.test(i.category.replace(/_/g, " ")))) {
      out.push({
        layer: "L2",
        code: "RISKY_PAYMENT_ITEM",
        severity: "high",
        points: P.RISKY_PAYMENT_ITEM,
        message: `Cart item ${k + 1} is cash-like (gift card, prepaid card, crypto or wire transfer).`,
        evidence: `${i.qty} × ${i.description} @ $${i.unitPrice}`,
        itemIndex: k,
      });
    }
  });
  return out;
}

export function isSuspiciousMerchant(domain: string, registry: RegistryMerchant[]): boolean {
  const d = domain.toLowerCase();
  return !registry.some((r) => r._id === d) || detectLookalike(d, registry) !== null;
}
