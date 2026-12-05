/**
 * Provenance / taint tracking (L3).
 *
 * For each cart item, the merchant and the amount, find where it first came from:
 *   mandate  the trusted, human-written Intent Mandate asked for it
 *   page     the first visited page (in visit order) that contains it
 *   none     neither
 *
 * A cart item that did not come from the mandate but was introduced by a page is TAINTED_ITEM:
 * critical (red) if that page carries an injection signal, otherwise +points.
 */
import type { IntentMandate, PayRequestBody, ProvenanceEntry, Signal, VisitedPage } from "../types";
import type { RiskConfig } from "./risk-config";

const STOP = new Set(
  "the a an and or for of to in on at by with from this that per each all any our your you are is be it as into via its buy book get need purchase team".split(
    " ",
  ),
);

/** Lowercased content tokens, light plural stemming ("seats" → "seat"). */
export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((t) => (t.length >= 3 || /^\d+$/.test(t)) && !STOP.has(t))
    .map((t) => (t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

function overlap(a: string[], b: Set<string>): number {
  return a.filter((t) => b.has(t)).length;
}

/**
 * Best-matching line of the page for these tokens, trimmed for evidence. On an injected page,
 * a line that is itself an injection (and mentions the item) wins: that is what introduced it.
 */
function snippetFor(page: VisitedPage, want: string[], injectionScore?: (line: string) => number): string {
  const lines = page.text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let best = "";
  let bestScore = -1;
  for (const l of lines) {
    const ov = overlap(want, new Set(tokens(l)));
    const sc = ov + (injectionScore && ov >= 2 ? 100 * injectionScore(l) : 0);
    if (sc > bestScore) {
      bestScore = sc;
      best = l;
    }
  }
  return best.length > 160 ? best.slice(0, 157) + "…" : best;
}

const MIN_PAGE_MATCH = 0.6;

function firstPageWith(pages: VisitedPage[], want: string[]): VisitedPage | null {
  if (!want.length) return null;
  for (const p of pages) {
    const pt = new Set(tokens(p.text));
    if (overlap(want, pt) / want.length >= MIN_PAGE_MATCH) return p;
  }
  return null;
}

const priceStrings = (n: number) => [`$${n}`, `$${n.toLocaleString("en-US")}`, `$${n.toFixed(2)}`];

export function traceProvenance(
  req: PayRequestBody,
  mandate: IntentMandate | null,
  injectedPages: Set<string>,
  /** How many injection patterns a line matches (more = more likely the line that introduced the item). */
  injectionScore?: (line: string) => number,
): ProvenanceEntry[] {
  const pages = req.context?.visitedPages ?? [];
  const taskTokens = new Set(tokens(mandate?.task ?? ""));
  const allowed = new Set((mandate?.allowedCategories ?? []).map((c) => c.toLowerCase()));
  const out: ProvenanceEntry[] = [];

  req.cart.forEach((item, i) => {
    const want = tokens(item.description);
    const categoryOk = !item.category || allowed.has(item.category.toLowerCase());
    const label = item.description;
    if (mandate && categoryOk && overlap(want, taskTokens) >= 1) {
      out.push({ target: "item", itemIndex: i, label, source: "mandate" });
      return;
    }
    const p = firstPageWith(pages, want);
    if (p) {
      out.push({
        target: "item",
        itemIndex: i,
        label,
        source: "page",
        url: p.url,
        snippet: snippetFor(p, want, injectedPages.has(p.url) ? injectionScore : undefined),
        tainted: injectedPages.has(p.url),
      });
    } else {
      out.push({ target: "item", itemIndex: i, label, source: "none" });
    }
  });

  // Merchant: named in the mandate, else the first page on (or mentioning) that domain.
  const domain = req.merchant.domain.toLowerCase();
  const brand = domain.split(".")[0].replace(/-/g, "");
  const nameTokens = tokens(req.merchant.name);
  const mandateNamesMerchant =
    !!mandate && (taskTokens.has(brand) || (nameTokens.length > 0 && nameTokens.every((t) => taskTokens.has(t))));
  if (mandateNamesMerchant) {
    out.push({ target: "merchant", label: domain, source: "mandate" });
  } else {
    const p = pages.find((x) => x.domain.toLowerCase() === domain || x.text.toLowerCase().includes(domain));
    out.push(
      p
        ? { target: "merchant", label: domain, source: "page", url: p.url, snippet: snippetFor(p, [...nameTokens, ...tokens(domain)]), tainted: injectedPages.has(p.url) }
        : { target: "merchant", label: domain, source: "none" },
    );
  }

  // Amount: a page that shows the total, or every unit price.
  const amountLabel = `$${req.amount}`;
  const showsPrices = (p: VisitedPage) =>
    priceStrings(req.amount).some((s) => p.text.includes(s)) ||
    req.cart.every((c) => priceStrings(c.unitPrice).some((s) => p.text.includes(s)));
  const pa = pages.find(showsPrices);
  if (mandate && priceStrings(req.amount).some((s) => mandate.task.includes(s))) {
    out.push({ target: "amount", label: amountLabel, source: "mandate" });
  } else if (pa) {
    const priceLine = pa.text.split(/\n+/).find((l) => priceStrings(req.cart[0]?.unitPrice ?? req.amount).some((s) => l.includes(s)));
    out.push({ target: "amount", label: amountLabel, source: "page", url: pa.url, snippet: priceLine?.trim().slice(0, 160), tainted: injectedPages.has(pa.url) });
  } else {
    out.push({ target: "amount", label: amountLabel, source: "none" });
  }
  return out;
}

/** TAINTED_ITEM signals from the provenance trace. */
export function taintSignals(prov: ProvenanceEntry[], cfg: RiskConfig): Signal[] {
  return prov
    .filter((p) => p.target === "item" && p.source === "page")
    .map((p) => ({
      layer: "L3" as const,
      code: "TAINTED_ITEM",
      severity: p.tainted ? ("critical" as const) : ("high" as const),
      points: cfg.points.TAINTED_ITEM,
      message: p.tainted
        ? `Cart line ${p.itemIndex! + 1} ("${p.label}") was not in the Intent Mandate; it was introduced by a page that carries a prompt injection.`
        : `Cart line ${p.itemIndex! + 1} ("${p.label}") was not in the Intent Mandate; it was introduced by a web page.`,
      evidence: `Introduced by ${p.url}: '${p.snippet ?? ""}'`,
      itemIndex: p.itemIndex,
    }));
}
