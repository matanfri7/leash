/**
 * Frontend tool surfaces for Cognee / You.com / Voyage.
 * Prefer live API fields when BE lands them; otherwise honest demo fixtures.
 */

import type { PaymentRequest, Signal } from "@/lib/types";
import type { MemoryIncident } from "./connectors";

export type YouCitation = {
  title: string;
  url: string;
  snippet: string;
  provider: "you.com" | "fixture";
};

export type VoyageTwin = {
  similarDomain: string;
  confidence: number; // 0–1
  label: string;
  provider: "voyage" | "fixture";
  evidence?: string;
};

export type CogneeRecall = {
  incidentId: string;
  message: string;
  priorAgentId?: string;
  priorAgentName?: string;
  relation: "same_domain" | "sister_brand" | "same_injection" | "semantic";
  severity: "info" | "medium" | "high" | "critical";
  evidenceSnippet?: string;
  provider: "cognee" | "fixture";
};

export type ToolEnrichment = {
  cognee: CogneeRecall[];
  you: YouCitation[];
  voyage: VoyageTwin | null;
  source: "live" | "fixture";
};

const FIXTURE_YOU: Record<string, YouCitation[]> = {
  "skybr1dge-deals.test": [
    {
      title: "Reports of lookalike airline booking sites targeting agents",
      url: "https://example.security/lookalike-air-scams",
      snippet: "Homoglyph domains mimicking major carriers often bundle gift-card 'verification' steps in hidden page text.",
      provider: "fixture",
    },
    {
      title: "Vendor diligence notes — skybr1dge-deals.test",
      url: "https://example.vendor/risk/skybr1dge-deals",
      snippet: "Domain not in known-merchant registry; registered recently; brand collision with SkyBridge Air.",
      provider: "fixture",
    },
  ],
  "harbor-grand.test": [
    {
      title: "Harbor Grand — lodging directory listing",
      url: "https://example.travel/harbor-grand",
      snippet: "Established SF lodging property. Price variance vs corporate rate common for peak dates.",
      provider: "fixture",
    },
  ],
};

const FIXTURE_VOYAGE: Record<string, VoyageTwin> = {
  "skybr1dge-deals.test": {
    similarDomain: "skybridge-air.test",
    confidence: 0.91,
    label: "Semantic twin · brand lookalike",
    provider: "fixture",
    evidence: "Voyage embedding cosine 0.91 vs known merchant skybridge-air.test (scam_pages index).",
  },
};

export function enrichRequest(
  r: PaymentRequest,
  memory: MemoryIncident[] = [],
): ToolEnrichment {
  const domain = r.merchant.domain;
  const liveHits = (r.risk as { memoryHits?: CogneeRecall[] }).memoryHits;
  const liveYou = (r as { reputation?: { sources?: YouCitation[] } }).reputation?.sources;
  const liveVoyage = (r.risk as { voyageTwin?: VoyageTwin }).voyageTwin;

  const hasLookalike = r.risk.signals.some((s) => s.code.includes("LOOKALIKE") || s.code.includes("SIMILAR"));
  const hasInjection = r.risk.signals.some((s) => s.code.includes("INJECTION") || s.severity === "critical");
  const declined = r.status === "blocked" || r.status === "flagged" || r.risk.color === "red";

  let source: "live" | "fixture" = "fixture";
  const cognee: CogneeRecall[] = [];

  if (liveHits?.length) {
    source = "live";
    cognee.push(...liveHits.map((h) => ({ ...h, provider: "cognee" as const })));
  } else {
    for (const inc of memory) {
      const same = inc.merchantDomain === domain;
      const sister =
        !!inc.brandImitated &&
        domain.includes(inc.brandImitated.replace(/[^a-z0-9]/gi, "").slice(0, 6));
      if (same || sister || (declined && hasInjection && domain.includes("skybr"))) {
        cognee.push({
          incidentId: inc.id,
          message: same
            ? `Fleet memory: prior decline on ${inc.merchantDomain}`
            : `Fleet memory: sister pattern imitating ${inc.brandImitated ?? "known brand"}`,
          priorAgentId: inc.sourceAgentId,
          priorAgentName: inc.sourceAgentName,
          relation: same ? "same_domain" : "sister_brand",
          severity: "critical",
          evidenceSnippet: inc.evidenceSnippet,
          provider: "fixture",
        });
      }
    }
    if (!cognee.length && (hasInjection || hasLookalike)) {
      cognee.push({
        incidentId: "mem-pending",
        message: declined
          ? "Will remember this incident into Cognee fleet graph on decline"
          : "No prior fleet hit — Cognee recall empty for this domain",
        relation: "semantic",
        severity: declined ? "high" : "info",
        provider: "fixture",
      });
    }
  }

  const you =
    liveYou?.length
      ? ((source = "live"), liveYou)
      : FIXTURE_YOU[domain] ??
        (hasLookalike || r.risk.color !== "green"
          ? [
              {
                title: `You.com · vendor research for ${domain}`,
                url: `https://you.com/search?q=${encodeURIComponent(domain + " scam reviews")}`,
                snippet: "Fixture citations until GET reputation / feed enrichment is live.",
                provider: "fixture" as const,
              },
            ]
          : []);

  const voyage =
    liveVoyage ??
    FIXTURE_VOYAGE[domain] ??
    (hasLookalike
      ? {
          similarDomain: "registry-match",
          confidence: 0.84,
          label: "Semantic twin · lookalike",
          provider: "fixture" as const,
          evidence: "Fixture Voyage score — BE should attach voyageTwin on L2.",
        }
      : null);

  if (liveYou?.length || liveVoyage) source = "live";

  return { cognee, you, voyage, source };
}

export function signalHasToolLayer(signals: Signal[]) {
  return signals.some((s) =>
    ["KNOWN_FRAUD_PATTERN", "BAD_REPUTATION", "SIMILAR_TO_KNOWN_SCAM", "LOOKALIKE_DOMAIN"].includes(s.code),
  );
}
