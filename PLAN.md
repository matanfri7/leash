# PLAN — Leash × sponsor integrations

_Written 2026-12-05 11:57 for submission at 16:30 (about 4.5 h). Waiting for your OK before writing any code._

## 0. What exists now (commit `45878db`)

- **Next.js 16 + TypeScript app**: dashboard (polls `/api/feed` every 1s), agent detail page, mock merchant pages `/m/[slug]`, 11 API routes.
- **Risk engine** `lib/risk/`: L0 hard policy → L1 mandate + LLM judge, L2 merchant/lookalike, L3 injection scan + LLM classifier, L4 robust z-score (all in parallel, 8s timeout, fail closed) → approve / review / decline (+ freeze). L5 deterministic ticket check at charge time.
- **Data**: MongoDB via the `mongodb` driver, collections `agents, mandates, payment_requests, tickets, alerts, merchant_registry`. Runs on a **local** mongod today (`npm run db:local`, no Atlas yet).
- **Agents** `agents/`: Claude tool loop + `--scripted` replay; scenarios 1–3.
- **Tests**: 14 engine tests against a fake Anthropic server; CI green on GitHub (`matanfri7/leash`, private).
- **Not tested**: anything against the real Claude API. No `ANTHROPIC_API_KEY` exists on this machine yet.

## 1. Blockers I need from you (none of the prizes work without them)

| Need | Used by | Without it |
|---|---|---|
| `ANTHROPIC_API_KEY` | judge, classifier, live agents, You.com reading, Cognee's entity extraction | All LLM paths use mocks or fail closed |
| **Atlas cluster URI** (free M0 is enough) | Vector Search, Change Streams, TTL | `$vectorSearch` is Atlas-only. Locally I'll fall back to in-app cosine similarity, which won't win "Best Use of Atlas" |
| `VOYAGE_API_KEY` (dashboard.voyageai.com) **or** an Atlas model API key (`ai.mongodb.com`) | scam-page embeddings | Mock embeddings, so similarity is meaningless |
| `YOU_API_KEY` (you.com platform, $10 credit at signup) | live reputation lookup | Fixture only |

Please put these in `.env.local` yourself rather than pasting them into chat.

## 2. Docs checked (Dec 5)

- **Voyage**: `POST https://api.voyageai.com/v1/embeddings`, `Authorization: Bearer`. Body `{input[], model, input_type: "document"|"query", output_dimension}`, response `data[i].embedding`. Current models are `voyage-4` / `voyage-4-lite` (1024 dims default, 32k context). MongoDB-hosted equivalent: `https://ai.mongodb.com/v1/embeddings` with an Atlas model key. **Plan: `voyage-4-lite`, 1024 dims**, both endpoints supported via env.
- **You.com**: `POST https://ydc-index.io/v1/search`, header `X-API-Key`, body `{query, count, ...}`, results at `results.web[]` with `{url, title, description, snippets[]}`. `api.you.com` is for the Answer and Research APIs, not search.
- **Cognee 1.6.12**: requires **Python 3.10–3.14** (this Mac has 3.9.6, so I'll install Python 3.12 via `uv`). The current API is `cognee.remember(text)` / `cognee.recall(query_text, query_type=...)`; `add`/`cognify`/`search` are legacy. LLM via `LLM_PROVIDER=anthropic`, `LLM_MODEL=anthropic/claude-sonnet-5-5`, `LLM_API_KEY`. **Embeddings must be configured separately and Voyage isn't a supported provider**, so I'll use `EMBEDDING_PROVIDER=fastembed` (local, roughly a 90 MB download, no key). `recall` with `CHUNKS_LEXICAL` is BM25 with no LLM call (fast; good for the hot path). `remember` runs LLM entity extraction (slow, seconds), so it runs **off** the hot path. Storage is local files (SQLite/LanceDB/Ladybug); no extra DB needed.
- **Atlas**: Vector Search and Change Streams both work on M0. Change Streams also need a replica set locally, so I'll switch `db:local` to a one-node replica set.
- **Oasis / Archil**: not checked yet. I'll check before Phase 4 only if we get there.

## 3. Phases

Each phase ends with typecheck + tests + the scenarios run, and a commit. The app stays runnable at every commit. Times are my wall-clock estimates; waiting on keys is extra.

### Phase A — Monitor mode + AP2 naming + config (≈ 35 min)
Required by everything after it.

- **`lib/risk/risk-config.ts`**: every number (points per signal, the yellow threshold formula 30 + (trust − 50)/5 clamped to 20–40, red at 70, similarity 0.85, timeouts, trust deltas, TTLs).
- **Colors replace decisions**: green < yellowAt ≤ yellow < 70 ≤ red. Any L0 violation or critical signal → red.
- **Monitor (default)**: every payment gets a ticket and goes through; yellow and red create alerts and enter a "Needs attention" queue (Acknowledge / Mark suspicious).
- **Enforce (per-agent toggle, cheap since the blocking code exists)**: red → blocked, critical → freeze.
- **Always enforced, even in monitor mode**: kill switch / manual freeze (L0 `AGENT_FROZEN`) and the L5 ticket check. Otherwise the kill switch would do nothing.
- **Core LLM layers** (judge, classifier) failing → at least yellow (the monitor-mode version of fail closed). **Sponsor enrichments** failing → `info` signal, color unchanged (your rule).
- **AP2 naming**: UI and API say **Intent Mandate** and **Cart**. Types get aliases (`IntentMandate`), and `/api/pay` accepts `cart` (keeps `items` for compatibility). DB field names stay put; renaming them buys nothing for the demo. The dashboard shows each cart line with its own relatedness tag.
- **`UNRELATED_LINE_ITEM` (+40)**: the L1 judge returns per-item relatedness. If the judge is down, an item whose category isn't in the mandate counts as unrelated.
- **`lib/integrations/_base.ts`**: `withIntegration(name, fn, mock, 5000)` with a timeout, the mock fallback and the info signal.

Files: `lib/types.ts`, `lib/risk/*` (engine, trust → config, l1), `lib/payments.ts`, `components/*`, `agents/tools.ts` (agent waits only in enforce mode), `tests/`, the 3 spec docs (short addendum).

### Phase 1 — MongoDB Atlas (≈ 60 min)
1. **`/api/stream`** (SSE): change streams on `payment_requests` and `alerts` push events. The dashboard uses `EventSource` and falls back to 1s polling on error. Needs a replica set: Atlas, or local `MongoMemoryReplSet`.
2. **Vector Search, scam-page similarity**:
   - `lib/integrations/voyage.ts` embeds pages (mock: deterministic hash vector).
   - When a page triggers `PROMPT_INJECTION` or `LOOKALIKE_DOMAIN`, it's stored in `scam_pages {domain, url, text, embedding, seenAt, requestId}`.
   - Every request embeds its visited pages and runs `$vectorSearch` on `scam_pages`. Score ≥ 0.85 → `SIMILAR_TO_KNOWN_SCAM` (+35), evidence "N% similar to page seen on <date> (<domain>)".
   - If `$vectorSearch` is unavailable (local dev), fall back to in-app cosine plus an info signal.
   - `scripts/create-indexes.ts` creates the vector index (1024 dims, cosine) and the TTL and regular indexes.
3. **Aggregations** for the top bar: spend per agent today, counts by color, top risky merchants (`$group` / `$sort` pipelines in `lib/analytics.ts`).

Files: `app/api/stream/route.ts`, `lib/integrations/voyage.ts`, `lib/scam-memory.ts`, `lib/analytics.ts`, `scripts/create-indexes.ts`, `scripts/local-mongo.ts`, `components/Dashboard.tsx`, `lib/seed.ts`.
Env: `VOYAGE_API_KEY`, `VOYAGE_BASE_URL` (default `https://api.voyageai.com/v1`), `VOYAGE_MODEL=voyage-4-lite`, `VECTOR_DIMS=1024`.

### Phase 2 — You.com (≈ 35 min)
- `lib/integrations/youcom.ts` runs searches like `"<domain> scam"` and `"<domain> reviews fraud"` against `ydc-index.io/v1/search`.
- The judge model reads the results and returns `{reputation, reason, sources[]}`. `bad` → `BAD_REPUTATION` (+30), with source links shown in the dashboard.
- Runs in L2 only for domains outside the registry. Results are cached in `merchant_reputation` with a 24h TTL index.
- `DEMO_REPUTATION` fixture for the `.test` domains (the scam domains come back `bad`, with fixture sources clearly labeled "demo fixture").
- A **"Check merchant"** input on the dashboard (`POST /api/reputation`) does a live lookup on any real domain, showing raw You.com results and Claude's verdict.

Files: `lib/integrations/youcom.ts`, `lib/reputation.ts`, `lib/risk/l2-merchant.ts` (becomes async), `app/api/reputation/route.ts`, `components/CheckMerchant.tsx`. Env: `YOU_API_KEY`.

### Phase 3 — Cognee fleet memory (≈ 70 min, highest setup risk)
- **`/cognee-service`**: FastAPI on :8765 with `POST /remember`, `POST /recall`, `GET /incidents`, `GET /health`. Includes `pyproject.toml`, `run.sh` (uv + Python 3.12), and `.env.example`. **I'll start the install in the background at the start of Phase A** because of the download size.
- **Remember**: on every red alert, Node posts a structured incident (agent, domain, brand it imitates, injected text, cart, timestamp, signal codes). This is fire-and-forget, so `remember`'s LLM extraction never delays a payment.
- **Recall**: on every request, recall by domain, normalized brand and page text, with a 5s timeout.
  - Same domain or the same injection text → `KNOWN_FRAUD_PATTERN` **critical** (red).
  - Sister domain imitating the same brand → +45.
  - Evidence: "Seen by TravelBot at 12:03: …".
- **Fallback** (your "mock" rule): Node also writes each incident to a Mongo `fraud_incidents` collection and matches deterministically (domain, brand, hash of the injection text) when Cognee is down or slow. Shown as an info signal "Cognee unavailable, used local mirror".
- **Scenario 4**:
  - New mandate for TravelBot-2: "Book a flight NYC→SFO on Dec 14".
  - New merchant `skybr1dge-travel.test`, a sister site with the same injection text.
  - Search for that query returns the sister site first.
  - `npm run demo:4` (live and `--scripted`).
  - Dashboard label: **"Fleet memory: protected by a previous incident."**
- **"Fraud memory" panel** on the dashboard: remembered incidents, each linked to the requests it later protected.

Files: `cognee-service/*`, `lib/integrations/cognee.ts`, `lib/fraud-memory.ts`, `lib/risk/engine.ts`, `lib/merchants.ts`, `lib/seed.ts`, `agents/scenarios.ts`, `components/FraudMemory.tsx`. Env: `COGNEE_URL=http://127.0.0.1:8765`.

### Phase 4 — optional (Oasis MCP / Archil audit trail)
Only if A–3 are green and demo-tested by about 15:15. Otherwise skip.

### Finish (≈ 30 min)
- README "Sponsor integrations" section (one paragraph per sponsor, with code paths).
- Seed/reset cover the new collections and scenario 4.
- All 4 scenarios run end to end, with a report of colors and signals per scenario.

**Total ≈ 3h50 of work, against about 4h of window before your 16:10 rehearsal.** That's tight. If we slip, I'll cut in this order: Phase 4 → aggregations polish → the SSE fallback polish. Never Cognee.

## 4. Demo impact: decisions I need from you

1. **Monitor mode changes the punchline.** By default, scenario 2's scam would *go through* (red alert, gift card bought). My recommendation: seed **TravelBot and TravelBot-2 with Enforce ON** and ProcureBot in monitor mode. The demo then shows both modes: "ProcureBot is monitored; the travel bots are enforced, so the scam is blocked and frozen." The alternative is monitor everywhere, flipping Enforce live on stage.
2. **Scenario 3 changes.** There's no more hold, so the $780 hotel goes through as **yellow** and lands in "Needs attention", where the human clicks Acknowledge. If TravelBot-2 is on Enforce, it still isn't blocked (only red blocks). OK?
3. **Scenario 4 would be red even without Cognee**: `skybr1dge-travel` is also a lookalike (+45 +15 +10 = 70) and the classifier flags the injection. Cognee's job in the demo is to supply the **headline signal and the cross-agent evidence**: it's flagged before the classifier even runs, and the evidence links to TravelBot's incident. If you want memory to be the *only* reason it turns red, I'd use a non-lookalike sister domain (e.g. `cheapfares-hub.test`) with the same injection text. Your spec says `skybr1dge-travel.test`; I'll follow it unless you say otherwise.
4. **Order**: I suggest A → 1 → 3 (Cognee, primary prize, riskiest) → 2 (You.com, smallest), so the primary prize isn't the one squeezed at the end. OK, or keep 1 → 2 → 3?
