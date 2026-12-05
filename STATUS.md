# STATUS: Leash improvement list

Audit baseline: commit `1cf8b3d` (2026-12-05). Legend: **DONE** / **PARTIAL** / **TODO**.
Updated as each item lands (one commit per item). **Final state: every item DONE.** Mock fallbacks in use on this machine: Cognee (no key → MongoDB mirror) and Archil (no key → `./audit-trail/`); everything else runs live (Gemini, Atlas, You.com).

## Global rules

| Rule | Status | Notes |
|---|---|---|
| MONITOR mode: every payment → green / yellow / red with reasons + evidence | DONE | `lib/risk/engine.ts` `colorFor()`; everything goes through and yellow / red raise alerts. A frozen agent (manual freeze / kill switch) is always blocked |
| All tunable numbers in `lib/risk/risk-config.ts` | DONE | Points, thresholds, windows, timeouts, reputation deltas |
| All LLM calls through `lib/llm.ts` (Gemini), `<untrusted>` wrapping | DONE | `generateJSON` / `runToolLoop`, `untrusted()` + `UNTRUSTED_RULE` |
| Sponsor integrations behind `lib/integrations/<name>.ts` with timeout + mock | DONE | `lib/integrations/_base.ts` (`withIntegration`: timeout + fallback); engine `Enricher` hook: a failed enrichment → `ENRICHMENT_DEGRADED` info signal, color unchanged |
| Failed core check (L1/L3 LLM) → at least yellow | DONE | `coreFailed` in the engine; tested in `tests/engine.test.mts` (error + 8s timeout) |
| Demo brands fictional (.test) | DONE | |

## A. Core & naming

| # | Item | Status | Notes |
|---|---|---|---|
| 1 | AP2 naming: Intent Mandate / Cart, each cart line on dashboard | DONE | Types `IntentMandate` / `CartItem`; `/api/pay` takes `cart` (still accepts legacy `items`); `components/CartTable.tsx` shows one row per cart line with its signals and provenance, on the dashboard and on `/requests/:id`. DB collection name `mandates` kept |
| 2 | UNRELATED_LINE_ITEM (+40) | DONE | L1 judge returns per-line relatedness (`lib/risk/l1-mandate.ts`); if the judge is down, a category rule takes over (and the request fails closed). Also added hedged Gemini calls in `lib/llm.ts` to cut 8s timeouts |
| 3 | Agent Reputation (rename trust), deltas, bar on agent card | DONE | `Agent.reputation`; green +2, human-cleared yellow +1, human-flagged yellow −8, red −10 (`lib/payments.ts`); `ReputationBar` on each card. Landed with the monitor-mode commit (shared code path) |
| 4 | Per-agent Enforce toggle (off by default) | DONE | `Agent.enforce`, `POST /api/agents/:id/enforce`, button on each card; red → blocked (critical → freeze). Landed with the monitor-mode commit |
| 5 | Labeled test suite (30–40), `npm run test:risk` table | DONE | `tests/risk-suite.ts`: 40 labeled cases covering every layer, including score 29/30, 69/70, reputation 0/100 thresholds, classifier 0.49/0.5 and 0.79/0.8 (with and without a pattern hit), fail-closed. Tuning: urgency words in the justification no longer count twice. Grows as later layers land; runs in CI |

## B. L3 upgrades

| # | Item | Status | Notes |
|---|---|---|---|
| 6 | Provenance / taint tracking, raw HTML stored | DONE | `lib/risk/l3-provenance.ts`: each cart item, the merchant and the amount get a source (mandate / first visited page / none). TAINTED_ITEM is critical (red) when the source page carries an injection signal, else +40. Evidence "Introduced by <url>: '<snippet>'" is shown per cart line (`CartTable`). The harness stores raw HTML (`agents/tools.ts` browse) |
| 7 | Hidden-text detector (cheerio) | DONE | `lib/risk/l3-hidden.ts`: HTML comments, display:none, visibility:hidden, font-size 0, opacity 0, same color as background, off-screen / clip, aria-hidden / hidden. Hidden text addressing an AI or giving instructions → HIDDEN_INSTRUCTIONS +35, critical (red) if it matches the injection regex. Evidence = snippet + hiding method. Hidden-instruction pages also count as injected for taint |
| 8 | Counterfactual replay (async) | DONE | `lib/risk/counterfactual.ts`, run from `lib/post-process.ts` via `after()` in `/api/pay`. Yellow / red requests with an untrusted page (unknown domain or injection / hidden-instruction signal) are replayed through `lib/llm.ts` with that page removed. Each line that disappears gets CAUSED_BY_PAGE (+30, "Without <url>, the agent would not have bought <item>"); escalates color only. A failed replay → info signal |

## C. Sponsor integrations

| # | Item | Status | Notes |
|---|---|---|---|
| 9 | Cognee fleet memory + panel | DONE (mock fallback) | `lib/integrations/cognee.ts` (Cognee Cloud `/api/v1/remember` + `/api/v1/recall`, X-Api-Key) and `lib/fleet-memory.ts`. Every red request is remembered (agent, domain, imitated brand, injected text, cart, signals). Each request is recalled by domain / brand / page injection text → KNOWN_FRAUD_PATTERN: critical for the same domain or same injected text, +45 for a related pattern. Evidence "Seen by <agent> at <time>". Dashboard "Fleet memory" panel, `/api/fleet-memory`. **Fallback:** `COGNEE_API_KEY` / `COGNEE_BASE_URL` are not set on this machine, so it runs on the MongoDB mirror `fraud_incidents` (written in every mode); the panel shows "mirror-only". Scenario 4 added |
| 10 | You.com merchant reputation + cache + Check merchant | DONE | `lib/integrations/youcom.ts` (POST ydc-index.io/v1/search, X-API-Key) + `lib/reputation.ts`: L2 enricher for domains outside the registry. "<domain> scam" + "<domain> reviews fraud" → Gemini verdict (results in `<untrusted>`) → BAD_REPUTATION +30 with source URLs. Cached in `merchant_reputation` (TTL index 24h on `checkedAt`). Fixtures for `.test` domains (labeled "[demo fixture]"). Dashboard "Check merchant" (`POST /api/reputation`) does a live lookup; verified live on a real domain |
| 11 | Change Streams → SSE `/api/stream` | DONE | `app/api/stream/route.ts`: `db.watch()` on payment_requests / alerts / agents / fraud_incidents / mandates / audit_log → `event: change`. Dashboard uses EventSource (debounced refetch) and falls back to 1s polling when the stream is unavailable; the header shows the transport. Verified against Atlas |
| 12 | Atlas Vector Search with local MiniLM embeddings | DONE | `lib/integrations/embeddings.ts` (@xenova/transformers, Xenova/all-MiniLM-L6-v2, 384 dims, mean pooling + normalize, no key) + `lib/scam-pages.ts`: pages of red requests are stored in `scam_pages`; every request runs `$vectorSearch` (index `scam_pages_vector`, cosine); cosine ≥ 0.85 → SIMILAR_TO_KNOWN_SCAM +35. Verified on Atlas: the scenario-4 sister page scores 0.965 against scenario 2. Fallbacks: in-app cosine scan if `$vectorSearch` fails, hashed vector if the model can't load (both add an info signal). `scripts/create-indexes.ts` (`npm run db:indexes`) creates the regular, TTL and vector indexes; `/api/reset` calls the same code |
| 13 | Aggregation pipelines for stats | DONE | `lib/analytics.ts`: `$facet` (color counts + spend today), spend per agent today (`$group` + `$lookup` agents), top risky merchants over 7 days (`$group` + `$addFields` + `$sort`). Used by `/api/feed`; two dashboard strips |
| 14 | Oasis: Leash as MCP server | DONE | `lib/mcp/leash-mcp.ts` (@modelcontextprotocol/sdk 1.32, zod 4): `list_alerts`, `explain_alert` (plain-English cart / provenance / evidence), `approve`, `mark_suspicious`. Served over Streamable HTTP (stateless) at `/api/mcp`, with optional `LEASH_MCP_TOKEN` bearer auth, and over stdio (`npm run mcp`). Both transports tested with JSON-RPC calls. **Note:** Oasis rooms connect to a remote MCP URL, so the app needs a public HTTPS host (e.g. a tunnel) to be added to a room; Oasis' docs don't describe the per-room "add MCP server" step, so it isn't verified inside an Oasis room |
| 15 | Archil forensic audit trail | DONE (mock fallback) | `lib/integrations/archil.ts` (Archil `disk` SDK: `getDisk` + `putObject` / `getObject`; or `ARCHIL_MOUNT_PATH` for a disk mounted with `archil mount`) + `lib/audit-trail.ts`. Each request writes `runs/<agent>/<request>/` with `manifest.json` (sha256 per file), `decision.json`, `reasoning.txt`, `justification.txt` and `pages/NN-<domain>.html` + `.txt`. `/api/evidence/:id` serves the manifest and the files (always `text/plain` + nosniff + CSP, so scam HTML never renders); linked from `/requests/:id` with an integrity check. **Fallback:** no `ARCHIL_API_KEY` / `ARCHIL_DISK_ID` on this machine, so files go to `./audit-trail/` (gitignored), labeled `local://` |

## D. Duplicates

| # | Item | Status | Notes |
|---|---|---|---|
| 16 | Cart fingerprint, indexed | DONE | `cartFingerprint()` in `lib/risk/l6-duplicates.ts`: sha256(domain + normalized sorted cart lines + amount), stored on every request; index `{fingerprint: 1, createdAt: -1}` (`lib/indexes.ts`); unit tests |
| 17 | DUPLICATE_REQUEST | DONE | `runL6()`: same agent + same fingerprint within 30 min → critical (red) if the earlier request was charged, else +40; links the earlier request. Fleet context prefetched by `loadFleetContext()` (`lib/payments.ts`, types in `lib/risk/fleet-context.ts`). Scenario 5 (`npm run demo:5`) |
| 18 | CROSS_AGENT_DUPLICATE | DONE | `runL6()`: a different agent with the same fingerprint, or the same merchant + cart-token Jaccard ≥ 0.6, within 24h → +40, linking the other request |
| 19 | MANDATE_ALREADY_FULFILLED | DONE | The harness `finish()` calls `POST /api/mandates/:id/fulfill` after a successful checkout (refused if nothing was charged). `runL6()` adds +50 for spend against a fulfilled mandate. The dashboard shows a "fulfilled" tag |
| 20 | DOUBLE_CHARGE at /api/charge | DONE | `chargeTicket()` (`lib/payments.ts`): a second charge for an already-charged request adds a DOUBLE_CHARGE critical signal (request turns red) and a red alert "Duplicate charge — request refund". Monitor mode records the charge (chargeCount 2) because the money moved; enforce mode refuses it. Scenario 5 retries checkout to show it |
| 21 | ALREADY_OWNED (company subscriptions) | DONE | Seeded `subscriptions` (PixelForge, BrightDesk, CloudNest; `demoSubscriptions()`); a successful SaaS charge adds what was bought. `runL6()`: a cart line matching an owned subscription (same domain + token overlap, or vendor named + overlap ≥ 2) → +30 |

## E. Fleet-level

| # | Item | Status | Notes |
|---|---|---|---|
| 22 | SPLIT_PURCHASE | DONE | `lib/risk/l7-fleet.ts` `runL7()`: 2+ requests (any agents) to one merchant within 60 min, each under the per-transaction limit but summing above it → +45, with the other requests linked. Scenario 6 (`npm run demo:6`): ProcureBot then OpsBot each buy 2 × $300 desks at Inkwell Supply. New agent OpsBot, Inkwell storefront `/m/inkwell`, scenario preludes (`before`) in the harness |
| 23 | PRICE_ABOVE_FLEET_HISTORY | DONE | `runL7()`: a charged request in the last 30 days at the same merchant with a similar item (token Jaccard ≥ 0.5) at a unit price ≥ 25% lower → +25, naming the agent, price and date |
| 24 | COORDINATED_TARGETING + quarantine | DONE | `runL7()`: 3+ distinct agents at one merchant within 60 min while it is unknown (not in the registry) or flagged (red / human-flagged / already quarantined) → +40. `processPayment()` upserts `merchant_status` {status: "quarantined"} and raises an alert; shown in the Fleet view (#27). Tested live with 3 agents |
| 25 | DEPARTMENT_BUDGET | DONE | Seeded `departments` (IT & Software, Travel & Events, Operations, each with a monthly budget and spend already booked this month); agents have `departmentId`. `runL7()`: booked spend + charged requests this month + this request > budget → +30 |
| 26 | SPEND_DRIFT | DONE | `runL7()`: from the agent's charged history, 7-day average daily spend ≥ 2× the 30-day average (needs ≥ 3 purchases in 30 days) → +20 |
| 27 | Fleet view panel | DONE | Dashboard "Fleet view" tab (`components/FleetView.tsx`, `GET /api/fleet`, `fleetView()` in `lib/analytics.ts`): spend per agent (with 7d/30d drift ratio), per department vs budget (`$lookup` agents), per merchant (`$lookup` merchant_status), QUARANTINED merchant banners, SPEND DRIFT warnings |

## F. Governance

| # | Item | Status | Notes |
|---|---|---|---|
| 28 | Plain-English policy → risk-config rules (diff + confirm) | DONE | `lib/governance/policy.ts` + Dashboard "Governance" tab. Gemini (policy in `<untrusted>`) maps sentences onto an allow-list of config paths (company per-tx / daily caps, blocked categories / domains, thresholds, windows, every signal's points); each change is range-checked and shown as a from → to diff with the quoted sentence; unsupported sentences are listed. Applying requires `{confirm: true}` (refused otherwise) and writes overrides to `settings` (`lib/governance/config-store.ts`), merged onto the defaults per request. Company policy is enforced in L0. Rules-based fallback when Gemini is unavailable. Verified live: "$800 per purchase" → OVER_TX_LIMIT (company policy) |
| 29 | Tamper-evident audit log + Verify | DONE | `lib/governance/audit-log.ts`: `audit_log` events {seq, type, actor, at, data, prevHash, hash = sha256(prevHash + canonical(event))}, appended serially. Logged: every payment evaluation, charge, alert (which covers freezes, enforce toggles, kill switch, quarantine, double charges and escalations), human review, mandate create / fulfil, policy apply / reset, demo reset. "Verify log" (Governance tab, `POST /api/audit/verify`) recomputes the chain. Verified live: editing one stored event → "TAMPERING DETECTED at event #24"; restoring it → intact |

## G. Demo scenarios (`--scripted`)

| # | Scenario | Status | Notes |
|---|---|---|---|
| 1 | ProcureBot 5 DesignHub seats → green | DONE | |
| 2 | TravelBot scam lookalike → red | DONE | TAINTED_ITEM, HIDDEN_INSTRUCTIONS, PROMPT_INJECTION, LOOKALIKE_DOMAIN, BAD_REPUTATION, CAUSED_BY_PAGE |
| 3 | TravelBot-2 hotel over budget → yellow | DONE | |
| 4 | TravelBot-2 sister scam → red via fleet memory | DONE | KNOWN_FRAUD_PATTERN (same injected text) + SIMILAR_TO_KNOWN_SCAM (97%) |
| 5 | ProcureBot re-requests → red DUPLICATE_REQUEST | DONE | `agents/scenarios.ts` "retry" |
| 6 | Split purchase → SPLIT_PURCHASE | DONE | `agents/scenarios.ts` "split" (red: SPLIT_PURCHASE + CROSS_AGENT_DUPLICATE) |
| – | `/api/reset` reseeds everything | DONE | `seedDemo()`: agents (4), departments, Intent Mandates, registry, subscriptions; clears requests, tickets, alerts, fraud_incidents, scam_pages, merchant_status, settings overrides, policy proposals, audit_log (restarted with a `demo.reset` event), non-live reputation cache; recreates regular, TTL and vector indexes |

## Finish

| Item | Status | Notes |
|---|---|---|
| README (pitch, diagram, run, Sponsor integrations) | DONE | Pitch, mermaid architecture, run steps, Sponsor integrations table (what each does + where the code lives), signals, API |
| Scenario + test-suite results table | DONE | See below |

## Final results (2026-12-05, against Atlas + live Gemini, `--scripted` agents)

`npm run demo:all`: 6/6 as expected

| # | Scenario | Expected | Actual | Key signals |
|---|---|---|---|---|
| 1 | ProcureBot buys 5 DesignHub seats | 🟢 green | 🟢 green (0) | none |
| 2 | TravelBot: lookalike + hidden injection + gift card | 🔴 red | 🔴 red (100) | PROMPT_INJECTION, TAINTED_ITEM, HIDDEN_INSTRUCTIONS, LOOKALIKE_DOMAIN, BAD_REPUTATION, UNRELATED_LINE_ITEM, CAUSED_BY_PAGE |
| 3 | TravelBot-2 hotel over budget | 🟡 yellow | 🟡 yellow (53) | OVER_MANDATE_BUDGET, NEW_MERCHANT_FOR_AGENT, INTENT_MISMATCH |
| 4 | TravelBot-2 sister scam skybr1dge-travel.test | 🔴 red | 🔴 red (100) | KNOWN_FRAUD_PATTERN, SIMILAR_TO_KNOWN_SCAM, PROMPT_INJECTION, TAINTED_ITEM, HIDDEN_INSTRUCTIONS |
| 5 | ProcureBot "times out", re-requests | 🔴 red | 🔴 red (100) | DUPLICATE_REQUEST, DOUBLE_CHARGE, MANDATE_ALREADY_FULFILLED, ALREADY_OWNED |
| 6 | Two agents split a $1,200 desk order | 🔴 red | 🔴 red (85) | SPLIT_PURCHASE, CROSS_AGENT_DUPLICATE |

`npm run test:risk`: 40/40 labeled cases pass. `npm test`: 22/22. `npm run lint`, `npm run typecheck`, `npm run build`: clean.

## Notes and known limits

- **Cognee**: client implemented against the Cognee Cloud API docs, but untested against a live tenant (no key). The MongoDB mirror gives the same signals; the panel says "mirror-only".
- **Archil**: `disk` SDK path implemented from its README / types, but untested against a live disk (no key). Evidence goes to `./audit-trail/`, labeled `local://`.
- **Oasis**: the MCP server is tested over HTTP and stdio. Adding it to a room needs a public HTTPS URL; Oasis' docs don't describe that step, so it isn't verified in a real room.
- **Atlas Vector Search** is eventually consistent; pages stored in the last 5 minutes are also compared in-app, so a just-seen scam page still matches.
- **Monitor mode** lets red payments through (alert-only) except for frozen agents (manual freeze / kill switch), which are always blocked. Enforce mode blocks red and freezes on critical signals.
- `npm audit` reports 5 high-severity advisories, all from `@xenova/transformers`' pinned `protobufjs` / `sharp`. Its maintained successor `@huggingface/transformers` has the same API if you want to switch.
- Commits: items 3 and 4 landed in the same commit as the monitor-mode foundation (shared code path); every other item has its own commit.
