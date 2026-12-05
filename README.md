# Leash — Spend Control for Autonomous Agents

Companies are starting to let AI agents buy things: SaaS seats, API credits, flights, hotels. A spending limit says *how much*, not *whether the purchase makes sense*, so an agent that reads one malicious web page can be talked into buying a gift card for a scammer within its limit. **Leash** sits between agents and company cards. Every agent task has a human-written **mandate**. Agents never see card numbers. To pay, they ask Leash, and the harness attaches the pages they actually read. A five-layer risk engine then scores the request: hard rules, an LLM mandate judge, merchant risk, prompt-injection detection, and behavioral anomaly. The result is **Approve** (single-use, merchant-locked card), **Hold for human review**, or **Decline** (and freeze the agent). *One agent did its job, one got scammed and was stopped, one needed a human, and only that one needed a human.*

> Track: 💸 Agentic Payments (overlaps 🕵️ Compliance & Financial Crime). All brands in the demo are fictional.

## Architecture

```mermaid
flowchart TD
    H[Human / finance team] -- creates mandate --> DB[(MongoDB)]
    A[Agent: Gemini tool loop] -- browse / search --> M["Mock merchants /m/slug"]
    A -- "request_payment(merchant, amount, items, justification)" --> HN[Harness]
    HN -- "+ visited pages + reasoning trace (agent can't edit)" --> PAY["/api/pay"]
    PAY --> L0{L0 hard policy<br/>deterministic}
    L0 -- violation --> DEC[DECLINE]
    L0 -- pass --> PAR["L1 mandate + LLM judge · L2 merchant/lookalike<br/>L3 injection scan + classifier · L4 behavior<br/>(parallel, 8s timeout, fail closed)"]
    PAR --> AGG[score 0–100 → decision]
    AGG -- "score < reviewAt(trust)" --> APP[APPROVE → single-use ticket]
    AGG -- "reviewAt ≤ score < 70 / layer down" --> REV[REVIEW → dashboard]
    AGG -- "score ≥ 70" --> DEC
    AGG -- critical signal --> FRZ[DECLINE + FREEZE]
    REV -- human approves --> APP
    APP -- "checkout(ticketId)" --> CH["/api/charge → L5 check<br/>(deterministic, < 50 ms)"]
    DASH[Dashboard, polls /api/feed every 1s] -.-> DB
```

| Layer | What it checks | Can it approve? |
|---|---|---|
| **L0** hard policy | frozen agent, active mandate, per-tx/daily limit, blocked category/domain | No. Any hit → **decline** |
| **L1** mandate | budget, allowed categories, items vs amount, **LLM judge** (justification in `<untrusted>` tags) | Adds points |
| **L2** merchant | new merchant, unknown merchant, **lookalike domain** (homoglyphs + Levenshtein), gift-card/crypto items | Adds points |
| **L3** manipulation | regex scan of visited pages + justification, **LLM injection classifier** | Critical → decline + freeze |
| **L4** behavior | robust z-score (median/MAD) vs history, velocity, repeat declines | Adds points |
| **L5** authorization | at charge time: ticket exists, unused, unexpired, same merchant, ≤ cap, agent not frozen | Deterministic gate |

Full spec: [`docs/03-Risk-Engine-Algorithm.md`](docs/03-Risk-Engine-Algorithm.md). Trust shifts the review threshold (`reviewAt = clamp(30 + (trust − 50)/5, 20, 40)`), so agents with a clean history earn more autonomy.

## Run it

Requires Node 20+.

```bash
npm install
cp .env.example .env.local      # then fill in GEMINI_API_KEY and the MONGODB_* fields

# No Atlas? Run a local MongoDB (persists to ./.mongo-data) in its own terminal:
npm run db:local

npm run seed                    # agents, mandates, merchant registry, history
npm run dev                     # dashboard at http://localhost:3000
```

Then, in another terminal, run the three demo agents:

```bash
npm run demo:1     # ProcureBot buys 5 DesignHub seats ($375)            → ✅ approved, charged
npm run demo:2     # TravelBot hits a lookalike site with a hidden prompt → ⛔ declined, card frozen
npm run demo:3     # TravelBot-2 wants a $780 hotel (budget $600)         → ⏸ held; click Approve on the dashboard
```

Add `--scripted` (e.g. `npm run demo:2 -- --scripted`) to replay a fixed sequence of tool calls without the agent LLM, for when the API is slow on stage. The risk engine still runs its LLM judge and classifier either way.

Reset between rehearsals with the **Reset demo** button or `curl -X POST localhost:3000/api/reset`.

### Environment

| Var | Default | Notes |
|---|---|---|
| `MONGODB_USER` / `MONGODB_PASSWORD` / `MONGODB_HOST` | — | Atlas database user, its password, and cluster host (`cluster0.xxxxx.mongodb.net`) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` | Optional full connection string; overrides the three above. Leave all empty for local via `npm run db:local` |
| `GEMINI_API_KEY` | – | From Google AI Studio. Needed for the L1 judge, the L3 classifier and the live agents. Without it, LLM layers fail closed and requests go to **review** |
| `JUDGE_MODEL` / `AGENT_MODEL` | `gemini-3.6-flash` | All LLM calls go through `lib/llm.ts` (`generateJSON`, `runToolLoop`) |
| `CARD_PROVIDER` | `mock` | `stripe` is a stretch goal stub |
| `BASE_URL` | `http://localhost:3000` | Used by the agent scripts |

## API

| Route | Purpose |
|---|---|
| `POST /api/pay` | Agent payment request → risk engine → `{decision, score, ticketId?, reasons}` |
| `POST /api/charge` | Merchant checkout `{ticketId, merchantDomain, amount}` → L5 |
| `GET /api/requests/:id` | Request status (agents poll this while held) |
| `POST /api/requests/:id/decide` | Human `{action: "approve" \| "deny"}` |
| `POST /api/agents/:id/freeze` | `{freeze: true \| false}` |
| `POST /api/kill-switch` | Freeze every agent |
| `GET /api/feed` | Dashboard data |
| `POST /api/mandates` | Create a mandate |
| `POST /api/reset` | Wipe and reseed demo data |
| `GET /m/:slug` | Fictional merchant storefronts (`designhub`, `skybridge`, `skybr1dge-deals`, `harbor-grand`) |

## Tests

```bash
npm test
```

Runs the engine against a local fake of the Gemini API. Covers the three worked examples from the spec (scores 2 → approve, decline + freeze, 53 → review), lookalike detection, z-scores, every L5 rejection, and fail-closed behavior: an LLM error **or an 8-second timeout** leads to review, never approve.

## Layout

```
app/            dashboard, agent detail page, API routes, /m/[slug] merchant pages
components/     Dashboard, AgentDetail, shared UI
lib/risk/       engine.ts + l0…l5 layers + trust.ts
lib/cards/      CardProvider interface, mock (default), stripe (stub)
lib/payments.ts DB-side flows: pay, charge, decide, freeze, feed
agents/         harness (Gemini tool loop + --scripted), tools, scenarios, run.ts
scripts/        seed.ts, local-mongo.ts
docs/           project overview, build brief, risk algorithm spec
```

Out of scope for the hackathon: real money, KYC, multi-currency, subscriptions, refunds, production auth.
