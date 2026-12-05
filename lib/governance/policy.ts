/**
 * Plain-English expense policy → risk-config rules (governance, F28).
 *   1. preview: Gemini (via lib/llm.ts, policy text wrapped in <untrusted>) maps sentences to
 *      changes on a fixed allow-list of config paths. Each change is validated; a diff is stored
 *      as a pending proposal. Nothing is applied.
 *   2. apply: only with explicit confirmation; writes the overrides and an audit-log event.
 * If Gemini is unavailable, a small deterministic phrase parser produces the proposal instead.
 */
import type { Collections } from "../db";
import { newId } from "../db";
import { generateJSON, untrusted, UNTRUSTED_RULE } from "../llm";
import { defaultRiskConfig, RISK_CONFIG } from "../risk/risk-config";
import { appendAudit } from "./audit-log";
import { applyOverrides, getOverrides, getPath, saveOverrides, type Overrides } from "./config-store";

type Kind = "number" | "categories" | "domains";
interface Allowed {
  path: string;
  kind: Kind;
  min?: number;
  max?: number;
  describe: string;
}

/** Everything a policy may change. Anything else is reported as unsupported. */
export const ALLOWED: Allowed[] = [
  { path: "policy.companyPerTxLimit", kind: "number", min: 0, max: 1_000_000, describe: "Company-wide max USD per transaction for every agent (0 = no cap). Over it → red." },
  { path: "policy.companyDailyLimit", kind: "number", min: 0, max: 10_000_000, describe: "Company-wide max USD per agent per day (0 = no cap). Over it → red." },
  { path: "policy.blockedCategories", kind: "categories", describe: "Purchase categories forbidden for all agents (snake_case, e.g. gift_cards, crypto, gambling, alcohol). In one → red." },
  { path: "policy.blockedDomains", kind: "domains", describe: "Merchant domains forbidden for all agents. → red." },
  { path: "thresholds.red", kind: "number", min: 30, max: 100, describe: "Risk score at or above which a request is red." },
  { path: "thresholds.yellowBase", kind: "number", min: 5, max: 60, describe: "Base yellow threshold for a reputation-50 agent." },
  { path: "l1.farOverBudgetRatio", kind: "number", min: 1, max: 5, describe: "Spend above this multiple of the mandate budget is 'far over budget'." },
  { path: "l6.duplicateWindowMin", kind: "number", min: 1, max: 1440, describe: "Minutes in which the same cart from the same agent is a duplicate." },
  { path: "l6.crossAgentWindowHours", kind: "number", min: 1, max: 720, describe: "Hours in which the same cart from another agent is a cross-agent duplicate." },
  { path: "l7.splitWindowMin", kind: "number", min: 5, max: 1440, describe: "Minutes in which purchases at one merchant are summed to detect split purchases." },
  { path: "l7.priceCheaperRatio", kind: "number", min: 0.05, max: 0.9, describe: "How much cheaper (fraction) a past purchase must be to flag overpaying." },
  { path: "l7.coordinatedAgents", kind: "number", min: 2, max: 20, describe: "Distinct agents hitting one unknown merchant within an hour that triggers quarantine." },
  { path: "l7.driftRatio", kind: "number", min: 1.2, max: 10, describe: "7-day vs 30-day spend rate ratio that counts as drift." },
  ...Object.keys(RISK_CONFIG.points).map((k) => ({
    path: `points.${k}`,
    kind: "number" as const,
    min: 0,
    max: 100,
    describe: `Points added by the ${k} signal.`,
  })),
];

export interface DiffRow {
  path: string;
  from: unknown;
  to: number | string[];
  reason: string;
  quote: string;
}

export interface Proposal {
  _id: string;
  text: string;
  diff: DiffRow[];
  unsupported: { quote: string; reason: string }[];
  source: "gemini" | "rules-fallback";
  status: "pending" | "applied" | "discarded";
  createdAt: Date;
  appliedAt?: Date;
}

const SYSTEM = `You convert a company's plain-English expense policy for AI purchasing agents into configuration changes for a risk engine.
${UNTRUSTED_RULE}
Only use the allowed config paths you are given. Propose a change only when a policy sentence clearly states it. Use snake_case lowercase categories (gift_cards, crypto, gambling, alcohol, travel, lodging, saas, office, …). Sentences that cannot be expressed with the allowed paths go in "unsupported". Quote the exact policy sentence for each change.`;

const SCHEMA = {
  type: "object",
  properties: {
    changes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          number: { type: "number" },
          list: { type: "array", items: { type: "string" } },
          reason: { type: "string" },
          quote: { type: "string" },
        },
        required: ["path", "reason", "quote"],
        additionalProperties: false,
      },
    },
    unsupported: {
      type: "array",
      items: {
        type: "object",
        properties: { quote: { type: "string" }, reason: { type: "string" } },
        required: ["quote", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["changes", "unsupported"],
  additionalProperties: false,
};

interface RawChange {
  path: string;
  number?: number;
  list?: string[];
  reason: string;
  quote: string;
}

async function llmConvert(text: string, current: Overrides): Promise<{ changes: RawChange[]; unsupported: Proposal["unsupported"] }> {
  const eff = applyOverrides(defaultRiskConfig(), current);
  const allowed = ALLOWED.map((a) => `- ${a.path} (${a.kind}; current ${JSON.stringify(getPath(eff, a.path))}): ${a.describe}`).join("\n");
  const prompt = `Allowed config paths:\n${allowed}\n\nCompany expense policy:\n${untrusted(text)}\n\nReturn JSON { "changes": [{ "path", "number" (for number paths) or "list" (for category / domain paths, the full new list), "reason", "quote" }], "unsupported": [{ "quote", "reason" }] }.`;
  return generateJSON(prompt, SCHEMA, { system: SYSTEM, timeoutMs: 20000, maxOutputTokens: 4096 });
}

/** Deterministic fallback for the most common phrases. */
function rulesConvert(text: string): { changes: RawChange[]; unsupported: Proposal["unsupported"] } {
  const changes: RawChange[] = [];
  const sentences = text.split(/(?<=[.!?\n])\s+/).map((s) => s.trim()).filter(Boolean);
  const cats: string[] = [];
  for (const s of sentences) {
    const amt = /\$\s?([\d,]+)/.exec(s)?.[1]?.replace(/,/g, "");
    if (amt && /(per (transaction|purchase|order)|single (purchase|transaction)|any (one )?purchase)/i.test(s)) {
      changes.push({ path: "policy.companyPerTxLimit", number: Number(amt), reason: "per-transaction cap", quote: s });
    } else if (amt && /(per day|daily|a day)/i.test(s)) {
      changes.push({ path: "policy.companyDailyLimit", number: Number(amt), reason: "daily cap", quote: s });
    }
    if (/(never|not|no|forbidden|prohibited|banned)/i.test(s)) {
      for (const [re, cat] of [
        [/gift ?cards?/i, "gift_cards"],
        [/crypto|bitcoin/i, "crypto"],
        [/gambl|casino|betting/i, "gambling"],
        [/alcohol|liquor|wine/i, "alcohol"],
      ] as const) {
        if (re.test(s)) cats.push(cat);
      }
    }
  }
  if (cats.length) changes.push({ path: "policy.blockedCategories", list: [...new Set(cats)], reason: "forbidden categories", quote: text.slice(0, 120) });
  return { changes, unsupported: changes.length ? [] : [{ quote: text.slice(0, 120), reason: "no rule recognized (Gemini unavailable, rules fallback)" }] };
}

/** Validate raw changes against the allow-list and build a diff against the current effective config. */
export function buildDiff(raw: RawChange[], current: Overrides) {
  const eff = applyOverrides(defaultRiskConfig(), current);
  const diff: DiffRow[] = [];
  const rejected: Proposal["unsupported"] = [];
  for (const ch of raw) {
    const a = ALLOWED.find((x) => x.path === ch.path);
    if (!a) {
      rejected.push({ quote: ch.quote, reason: `"${ch.path}" is not a configurable rule` });
      continue;
    }
    const from = getPath(eff, a.path);
    let to: number | string[];
    if (a.kind === "number") {
      const n = Number(ch.number);
      if (!Number.isFinite(n) || (a.min !== undefined && n < a.min) || (a.max !== undefined && n > a.max)) {
        rejected.push({ quote: ch.quote, reason: `${a.path}: ${ch.number} is out of range [${a.min}, ${a.max}]` });
        continue;
      }
      to = n;
    } else {
      const norm = (x: string) => (a.kind === "categories" ? x.toLowerCase().trim().replace(/[\s-]+/g, "_") : x.toLowerCase().trim());
      const list = (ch.list ?? []).map(norm).filter((x) => /^[a-z0-9_.-]{2,60}$/.test(x));
      // policies add restrictions; never silently drop existing ones
      to = [...new Set([...((from as string[]) ?? []), ...list])];
    }
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    const prev = diff.findIndex((d) => d.path === a.path);
    const row = { path: a.path, from, to, reason: ch.reason, quote: ch.quote };
    if (prev >= 0) diff[prev] = row;
    else diff.push(row);
  }
  return { diff, rejected };
}

const proposals = (c: Collections) => c.db.collection<Proposal>("policy_proposals");

export async function previewPolicy(c: Collections, text: string): Promise<Proposal> {
  const t = text.trim();
  if (t.length < 10) throw new Error("paste a policy (at least a sentence)");
  if (t.length > 20000) throw new Error("policy too long (max 20,000 characters)");
  const current = (await getOverrides(c)).overrides;
  let source: Proposal["source"] = "gemini";
  let raw: { changes: RawChange[]; unsupported: Proposal["unsupported"] };
  try {
    raw = await llmConvert(t, current);
  } catch (e) {
    console.warn("[policy] Gemini unavailable, rules fallback:", e instanceof Error ? e.message : e);
    source = "rules-fallback";
    raw = rulesConvert(t);
  }
  const { diff, rejected } = buildDiff(raw.changes ?? [], current);
  const p: Proposal = {
    _id: newId("pol"),
    text: t,
    diff,
    unsupported: [...(raw.unsupported ?? []), ...rejected],
    source,
    status: "pending",
    createdAt: new Date(),
  };
  await proposals(c).insertOne(p);
  return p;
}

export async function applyPolicy(c: Collections, proposalId: string, confirm: boolean, by = "dashboard") {
  if (confirm !== true) throw new Error("confirmation required: send { confirm: true }");
  const p = await proposals(c).findOne({ _id: proposalId });
  if (!p) throw new Error("proposal not found");
  if (p.status !== "pending") throw new Error(`proposal is already ${p.status}`);
  const current = (await getOverrides(c)).overrides;
  const next: Overrides = { ...current };
  for (const d of p.diff) next[d.path] = d.to;
  await saveOverrides(c, next, { by, proposalId });
  await proposals(c).updateOne({ _id: proposalId }, { $set: { status: "applied", appliedAt: new Date() } });
  await appendAudit(c, { type: "policy.applied", actor: by, data: { proposalId, diff: p.diff } });
  return { applied: p.diff.length, overrides: next };
}

export async function resetPolicy(c: Collections, by = "dashboard") {
  await saveOverrides(c, {}, { by });
  await appendAudit(c, { type: "policy.reset", actor: by, data: {} });
  return { overrides: {} };
}
