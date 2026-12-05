# Leash: spend monitoring for autonomous agents

Companies are starting to let AI agents buy things: SaaS seats, flights, hotels, office supplies. A spending limit says *how much*, not *whether the purchase makes sense*. An agent that reads one malicious web page can be talked into buying a gift card for a scammer while staying under its limit. Two agents can split one order to dodge a cap, and an agent that "times out" can pay twice. **Leash** sits between a fleet of agents and the company's cards. Every task has a human-written **AP2 Intent Mandate**. Agents never see card numbers; to pay, they submit an AP2 **Cart**, and the harness attaches the pages they actually read, including the raw HTML. A layered risk engine then colors every payment **green / yellow / red** with plain-English reasons and evidence. It traces where each cart line came from, finds hidden instructions, replays the decision without the suspicious page, remembers fraud across the whole fleet, and catches duplicates and split purchases. Leash runs in **monitor mode** (alert-only) by default; flip **Enforce** per agent and red is blocked.

> Track: Agentic Payments (overlaps Compliance & Financial Crime). All brands in the demo are fictional (`.test` domains).

## Architecture

```mermaid
flowchart TD
    H[Finance team] -- "AP2 Intent Mandate" --> DB[(MongoDB Atlas)]
    A["Agent (Gemini tool loop or --scripted)"] -- browse / search --> M["Mock merchants /m/slug"]
    A -- "request_payment(Cart, justification)" --> HN[Harness]
    HN -- "+ visited pages, raw HTML, reasoning trace" --> PAY["/api/pay"]
    PAY --> ENG{{"Risk engine: all layers in parallel"}}
    ENG --- L0["L0 hard policy (agent + company policy)"]
    ENG --- L1["L1 Intent Mandate: budget, categories, Gemini judge, UNRELATED_LINE_ITEM"]
    ENG --- L2["L2 merchant: lookalike, risky items, You.com reputation"]
    ENG --- L3["L3 manipulation: injection regex + Gemini classifier, hidden text (cheerio), provenance/taint, Atlas Vector Search"]
    ENG --- L4["L4 behavior: robust z-score, velocity"]
    ENG --- L6["L6 duplicates: fingerprint, cross-agent, fulfilled mandate, already owned"]
    ENG --- L7["L7 fleet: split purchase, price history, coordinated targeting, dept budget, drift"]
    ENG --- MEM["Fleet memory (Cognee)"]
    ENG --> COL["green / yellow / red + reasons"]
    COL -- "monitor: ticket issued, alerts" --> CH["/api/charge: L5 + DOUBLE_CHARGE"]
    COL -- "enforce + red: blocked" --> BLK[Blocked / frozen]
    PAY -. "after(): counterfactual replay, remember incident, embed scam page, Archil evidence" .-> POST[Post-processing]
    DB -- "Change Streams" --> SSE["/api/stream (SSE)"] --> DASH[Dashboard]
    DASH -- "Clear / Mark suspicious, Enforce, Kill switch" --> DB
    OASIS["Oasis room"] -- "MCP: list_alerts, explain_alert, approve, mark_suspicious" --> MCP["/api/mcp"]
```

**Colors.** green < yellowAt(reputation) ≤ yellow < 70 ≤ red, where `yellowAt = clamp(30 + (reputation − 50)/5, 20, 40)`. Any L0 policy violation or critical signal (confirmed injection, tainted cart line, known fraud pattern, charged duplicate) is red. A failed core LLM check (L1 judge, L3 classifier) is at least yellow (fail closed). A failed sponsor enrichment adds an `info` signal and never changes the color. All tunable numbers live in [`lib/risk/risk-config.ts`](lib/risk/risk-config.ts); confirmed governance policies override them at runtime.

**Agent Reputation** starts at 50: green +2, human-cleared yellow +1, human-flagged yellow −8, red −10. Agents with a clean record earn a higher yellow threshold.

## Run it

Requires Node 22.19+.

```bash
npm install
cp .env.example .env.local      # fill in GEMINI_API_KEY and the MONGODB_* fields (Atlas); sponsor keys are optional
npm run db:indexes              # regular + TTL + Atlas Vector Search indexes (also done by /api/reset)
npm run seed                    # agents, departments, Intent Mandates, registry, subscriptions
npm run dev                     # dashboard at http://localhost:3000
```

Run the demo scenarios in another terminal (add `--scripted` to replay fixed tool calls without the agent LLM; the risk engine still calls Gemini):

```bash
npm run demo:1   # ProcureBot buys 5 DesignHub seats                         → green
npm run demo:2   # TravelBot: lookalike site, hidden injection, gift card      → red  (taint, hidden text, injection, lookalike)
npm run demo:3   # TravelBot-2: hotel over budget                              → yellow
npm run demo:4   # TravelBot-2: sister scam site skybr1dge-travel.test        → red  (fleet memory, vector similarity)
npm run demo:5   # ProcureBot "times out", re-requests and re-charges          → red  (DUPLICATE_REQUEST, DOUBLE_CHARGE)
npm run demo:6   # ProcureBot + OpsBot split a $1,200 desk order               → red  (SPLIT_PURCHASE)
npm run demo:all # reset, run all six scripted, print expected vs actual
```

Tests: `npm test` (unit tests against a local fake Gemini) and `npm run test:risk` (40 labeled scenarios with boundary cases, printed as a pass/fail table). Reset with the dashboard button or `curl -X POST localhost:3000/api/reset`; it reseeds every collection and recreates the indexes.

## Sponsor integrations

Every integration sits behind `lib/integrations/<name>.ts` with a timeout and a mock fallback ([`_base.ts`](lib/integrations/_base.ts)).

| Sponsor | What it does in Leash | Code |
|---|---|---|
| **Google Gemini** | The single LLM interface: L1 Intent Mandate judge (with per-line relatedness), L3 injection classifier, counterfactual replay, You.com result summarization, plain-English policy → rules, and the demo agents' tool loop. Untrusted text (pages, agent justifications, search results, pasted policies) is wrapped in `<untrusted>` tags and the model is told to ignore instructions inside them. Hedged requests within an 8s budget. | [`lib/llm.ts`](lib/llm.ts) |
| **MongoDB Atlas** | Primary store. **Change Streams** → SSE `/api/stream` for the live dashboard (polling fallback). **Atlas Vector Search**: pages from red requests are embedded locally (MiniLM, 384 dims) into `scam_pages`; `$vectorSearch` flags new pages ≥ 0.85 cosine-similar → `SIMILAR_TO_KNOWN_SCAM`. **Aggregation pipelines** for dashboard stats and the Fleet view. **TTL index** for the 24h reputation cache. | [`app/api/stream`](app/api/stream/route.ts), [`lib/scam-pages.ts`](lib/scam-pages.ts), [`lib/integrations/embeddings.ts`](lib/integrations/embeddings.ts), [`lib/analytics.ts`](lib/analytics.ts), [`lib/indexes.ts`](lib/indexes.ts), [`scripts/create-indexes.ts`](scripts/create-indexes.ts) |
| **You.com** | Merchant reputation for domains outside the registry: searches "`<domain>` scam" and "`<domain>` reviews fraud", Gemini summarizes → `BAD_REPUTATION` (+30) with source URLs. Cached 24h in `merchant_reputation`. Dashboard "Check merchant" box does a live lookup on any real domain. `.test` domains use labeled fixtures. | [`lib/integrations/youcom.ts`](lib/integrations/youcom.ts), [`lib/reputation.ts`](lib/reputation.ts), [`app/api/reputation`](app/api/reputation/route.ts) |
| **Cognee** | Fleet memory. Every red incident (agent, domain, imitated brand, injected text, cart, signals) is remembered in Cognee Cloud (`/api/v1/remember`); each request recalls by domain / brand / page text (`/api/v1/recall`) → `KNOWN_FRAUD_PATTERN` (red for the same domain or same injected text, +45 for a related pattern), evidence "Seen by `<agent>` at `<time>`". "Fleet memory" panel on the dashboard. A MongoDB mirror (`fraud_incidents`) is written in every mode and is the fallback. | [`lib/integrations/cognee.ts`](lib/integrations/cognee.ts), [`lib/fleet-memory.ts`](lib/fleet-memory.ts), [`components/FleetMemoryPanel.tsx`](components/FleetMemoryPanel.tsx) |
| **Oasis** | Leash is an MCP server, so a finance teammate can triage alerts from an Oasis room: `list_alerts`, `explain_alert` (plain-English cart / provenance / evidence), `approve`, `mark_suspicious`. Streamable HTTP at `/api/mcp` (stateless; optional `LEASH_MCP_TOKEN` bearer auth). Expose it on a public HTTPS URL (e.g. a tunnel) and add it to the room. Also available over stdio (`npm run mcp`). | [`lib/mcp/leash-mcp.ts`](lib/mcp/leash-mcp.ts), [`app/api/mcp`](app/api/mcp/route.ts), [`scripts/mcp-server.ts`](scripts/mcp-server.ts) |
| **Archil** | Forensic audit trail. Every agent run's evidence (visited pages with raw HTML, reasoning trace, justification, decision JSON, a sha256 manifest) is written to an Archil disk via the `disk` SDK (or a disk mounted with `archil mount`). Linked from each request's detail page; files are served as `text/plain` so scam HTML never renders. Fallback: `./audit-trail/`. | [`lib/integrations/archil.ts`](lib/integrations/archil.ts), [`lib/audit-trail.ts`](lib/audit-trail.ts), [`app/api/evidence`](app/api/evidence/[id]/route.ts) |

## Signals

| Layer | Signals |
|---|---|
| L0 policy | AGENT_FROZEN, NO_ACTIVE_MANDATE, OVER_TX_LIMIT, OVER_DAILY_LIMIT, BLOCKED_CATEGORY, BLOCKED_DOMAIN (all red) |
| L1 Intent Mandate | OVER / FAR_OVER_MANDATE_BUDGET, CATEGORY_OUTSIDE_MANDATE, ITEMS_AMOUNT_MISMATCH, INTENT_MISMATCH, **UNRELATED_LINE_ITEM** |
| L2 merchant | NEW_MERCHANT_FOR_AGENT, UNKNOWN_MERCHANT, LOOKALIKE_DOMAIN, RISKY_PAYMENT_ITEM, **BAD_REPUTATION** |
| L3 manipulation | PROMPT_INJECTION, SUSPECTED_INJECTION, PATTERN_ONLY, PRESSURE_LANGUAGE, JUSTIFICATION_ECHOES_PAGE, **TAINTED_ITEM**, **HIDDEN_INSTRUCTIONS**, **CAUSED_BY_PAGE** (async), **SIMILAR_TO_KNOWN_SCAM** |
| L4 behavior | AMOUNT_EXTREME, AMOUNT_ANOMALY, HIGH_VELOCITY, REPEAT_RED |
| L5 charge | L5_* ticket checks, **DOUBLE_CHARGE** ("Duplicate charge — request refund") |
| L6 duplicates | **DUPLICATE_REQUEST**, **CROSS_AGENT_DUPLICATE**, **MANDATE_ALREADY_FULFILLED**, **ALREADY_OWNED** |
| L7 fleet | **SPLIT_PURCHASE**, **PRICE_ABOVE_FLEET_HISTORY**, **COORDINATED_TARGETING** (+ quarantine), **DEPARTMENT_BUDGET**, **SPEND_DRIFT** |
| MEM | **KNOWN_FRAUD_PATTERN** |

**Governance.** The *Governance* tab turns a pasted plain-English expense policy into risk-config changes (Gemini, allow-listed paths). It shows a from → to diff with the quoted sentence and applies only after explicit confirmation. Every event (evaluations, charges, alerts, reviews, policy changes) goes into a hash-chained **audit log**; *Verify log* recomputes the chain and names the first tampered event.

## API

| Route | Purpose |
|---|---|
| `POST /api/pay` | Intent Mandate id + Cart → `{color, status, blocked, score, ticketId?, reasons}` |
| `POST /api/charge` | Merchant checkout `{ticketId, merchantDomain, amount}` → L5 / DOUBLE_CHARGE |
| `GET /api/requests/:id` · `POST /api/requests/:id/decide` | Request detail · human `{action: "clear" \| "flag"}` |
| `POST /api/agents/:id/enforce` · `/freeze` · `POST /api/kill-switch` | Enforce toggle, freeze, freeze all |
| `POST /api/mandates` · `POST /api/mandates/:id/fulfill` | Create an Intent Mandate · mark fulfilled (harness `finish()`) |
| `GET /api/feed` · `GET /api/stream` · `GET /api/fleet` | Dashboard data · SSE change stream · Fleet view |
| `GET /api/fleet-memory` · `POST /api/reputation` | Fleet memory panel · Check merchant |
| `GET /api/evidence/:id[?file=]` | Archil forensic audit trail |
| `GET/POST /api/policy` · `POST /api/policy/apply` · `/reset` | Governance policy preview / apply (`confirm: true`) / reset |
| `GET /api/audit` · `POST /api/audit/verify` | Audit log · verify the hash chain |
| `POST /api/mcp` | MCP server (Oasis) |
| `POST /api/reset` | Wipe and reseed everything (collections + indexes) |

## Layout

```
app/                dashboard, /agents/:id, /requests/:id, API routes, /m/[slug] merchant pages
components/         Dashboard, CartTable, RequestDetail, FleetView, FleetMemoryPanel, CheckMerchant, Governance, AuditLogPanel
lib/risk/           engine.ts, risk-config.ts, l0…l7 layers, provenance, hidden text, counterfactual, fleet context
lib/integrations/   _base, cognee, youcom, embeddings, archil
lib/governance/     policy (plain-English → rules), config-store, audit-log
lib/                payments.ts (pay / charge / review / freeze), post-process.ts, fleet-memory.ts, reputation.ts,
                    scam-pages.ts, audit-trail.ts, analytics.ts, indexes.ts, mcp/, llm.ts, seed.ts
agents/             harness (Gemini tool loop + --scripted), tools, scenarios 1–6, run.ts
scripts/            seed, create-indexes, run-demo, mcp-server, local-mongo
tests/              engine + unit tests (fake Gemini), risk-suite.ts (npm run test:risk)
```

Out of scope for the hackathon: real money, KYC, multi-currency, refunds execution, production auth.
