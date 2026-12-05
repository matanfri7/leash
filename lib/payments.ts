import { cardProvider } from "./cards/provider";
import { cols, newId, type Collections } from "./db";
import { dashboardStats } from "./analytics";
import { appendAudit } from "./governance/audit-log";
import { getEffectiveConfig } from "./governance/config-store";
import { fleetMemoryEnricher } from "./fleet-memory";
import { reputationEnricher } from "./reputation";
import { similarScamEnricher } from "./scam-pages";
import { evaluate } from "./risk/engine";
import { authorizeCharge } from "./risk/l5-authorization";
import { cartFingerprint } from "./risk/l6-duplicates";
import type { Department, FleetContext, Subscription } from "./risk/fleet-context";
import { clampReputation, RISK_CONFIG } from "./risk/risk-config";
import type {
  Agent,
  ChargeBody,
  Color,
  PayRequestBody,
  PayResponse,
  PaymentRequest,
  RequestStatus,
  Severity,
} from "./types";

const MIN = 60 * 1000;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ---------- validation ----------

const isStr = (x: unknown): x is string => typeof x === "string" && x.length > 0;
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

type RawCartItem = { description?: unknown; qty?: unknown; unitPrice?: unknown; category?: unknown };

export function parsePayBody(raw: unknown): PayRequestBody {
  const b = raw as (Partial<PayRequestBody> & { items?: RawCartItem[] }) | null;
  if (!b || typeof b !== "object") throw new HttpError(400, "body must be a JSON object");
  if (!isStr(b.agentId)) throw new HttpError(400, "agentId is required");
  if (!isStr(b.mandateId)) throw new HttpError(400, "mandateId (Intent Mandate id) is required");
  const m = b.merchant;
  if (!m || !isStr(m.name) || !isStr(m.domain) || !isStr(m.category)) {
    throw new HttpError(400, "merchant {name, domain, category} is required");
  }
  if (!isNum(b.amount) || b.amount <= 0) throw new HttpError(400, "amount must be a positive number");
  // AP2: the request's line items are the Cart. `items` is accepted for older clients.
  const cart = (Array.isArray(b.cart) ? b.cart : b.items) as RawCartItem[] | undefined;
  if (!Array.isArray(cart) || !cart.length) throw new HttpError(400, "cart must be a non-empty array");
  for (const i of cart) {
    if (!i || !isStr(i.description) || !isNum(i.qty) || !isNum(i.unitPrice)) {
      throw new HttpError(400, "each cart item needs description, qty, unitPrice");
    }
  }
  const pages = Array.isArray(b.context?.visitedPages) ? b.context.visitedPages : [];
  return {
    agentId: b.agentId,
    mandateId: b.mandateId,
    merchant: { name: m.name, domain: m.domain.toLowerCase(), category: m.category.toLowerCase() },
    amount: b.amount,
    cart: cart.map((i) => ({
      description: i.description as string,
      qty: i.qty as number,
      unitPrice: i.unitPrice as number,
      category: i.category ? String(i.category).toLowerCase() : undefined,
    })),
    justification: typeof b.justification === "string" ? b.justification : "",
    context: {
      visitedPages: pages
        .filter((p) => p && isStr(p.url))
        .map((p) => ({
          url: p.url,
          domain: String(p.domain ?? ""),
          text: String(p.text ?? ""),
          html: typeof p.html === "string" ? p.html : undefined,
          fetchedAt: p.fetchedAt ? new Date(p.fetchedAt) : new Date(),
        })),
      reasoningTrace: typeof b.context?.reasoningTrace === "string" ? b.context.reasoningTrace : "",
    },
  };
}

// ---------- helpers ----------

export async function addAlert(
  c: Collections,
  a: { agentId: string; requestId?: string; severity: Severity; color?: Color; message: string },
) {
  const _id = newId("alt");
  await c.alerts.insertOne({ _id, createdAt: new Date(), state: "open", ...a });
  await appendAudit(c, { type: "alert.raised", actor: "leash", data: { alertId: _id, ...a } });
}

async function adjustReputation(c: Collections, agentId: string, delta: number) {
  if (!delta) return;
  const agent = await c.agents.findOne({ _id: agentId });
  if (!agent) return;
  await c.agents.updateOne({ _id: agentId }, { $set: { reputation: clampReputation(agent.reputation + delta) } });
}

/** Freeze an agent (idempotent) and raise a critical alert. */
export async function freezeAgent(c: Collections, agentId: string, reason: string, requestId?: string) {
  const res = await c.agents.updateOne(
    { _id: agentId, status: { $ne: "frozen" } },
    { $set: { status: "frozen", frozenReason: reason } },
  );
  if (res.modifiedCount === 0) return false;
  const agent = await c.agents.findOne({ _id: agentId });
  await addAlert(c, {
    agentId,
    requestId,
    severity: "critical",
    color: "red",
    message: `${agent?.name ?? agentId} FROZEN: ${reason}`,
  });
  return true;
}

async function issueTicket(c: Collections, request: PaymentRequest) {
  const expiresAt = new Date(Date.now() + RISK_CONFIG.tickets.ttlMin * MIN);
  const card = await cardProvider().issue({
    requestId: request._id,
    agentId: request.agentId,
    merchantDomain: request.merchant.domain,
    amountCap: request.amount,
    expiresAt,
  });
  await c.tickets.insertOne({
    _id: card.ticketId,
    requestId: request._id,
    agentId: request.agentId,
    merchantDomain: request.merchant.domain,
    amountCap: request.amount,
    expiresAt,
    used: false,
    last4: card.last4,
  });
  return card.ticketId;
}

/** Everything L6 / L7 need about the rest of the fleet, in a few queries. */
export async function loadFleetContext(c: Collections): Promise<FleetContext> {
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [requests, subscriptions, departments, agents, quarantined] = await Promise.all([
    c.requests
      .find(
        { createdAt: { $gte: since } },
        { projection: { agentId: 1, mandateId: 1, merchant: 1, amount: 1, cart: 1, fingerprint: 1, charged: 1, status: 1, "risk.color": 1, createdAt: 1 } },
      )
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray(),
    c.db.collection<Subscription>("subscriptions").find({}).toArray(),
    c.db.collection<Department>("departments").find({}).toArray(),
    c.agents.find({}, { projection: { name: 1, departmentId: 1, policy: 1, history: 1 } }).toArray(),
    c.db.collection<{ _id: string; status: string }>("merchant_status").find({ status: "quarantined" }).toArray(),
  ]);
  return {
    now,
    requests: requests.map((r) => ({
      _id: r._id,
      agentId: r.agentId,
      mandateId: r.mandateId,
      merchant: r.merchant,
      amount: r.amount,
      cart: r.cart ?? [],
      fingerprint: r.fingerprint,
      charged: r.charged,
      status: r.status,
      color: r.risk?.color ?? "green",
      createdAt: r.createdAt,
    })),
    subscriptions,
    departments,
    agents,
    quarantined: quarantined.map((q) => q._id),
  };
}

const SEVERITY_FOR: Record<Color, Severity> = { green: "info", yellow: "medium", red: "high" };

// ---------- agent pays ----------

export async function processPayment(body: PayRequestBody): Promise<PayResponse> {
  const c = await cols();
  const agent = await c.agents.findOne({ _id: body.agentId });
  if (!agent) throw new HttpError(404, `unknown agent ${body.agentId}`);
  const cfg = await getEffectiveConfig(c); // defaults + confirmed governance overrides
  const now = Date.now();
  const [mandate, registry, lastWindow, redRecent] = await Promise.all([
    c.mandates.findOne({ _id: body.mandateId }),
    c.merchants.find({}).toArray(),
    c.requests.countDocuments({
      agentId: agent._id,
      createdAt: { $gte: new Date(now - cfg.l4.velocityWindowMin * MIN) },
    }),
    c.requests.countDocuments({
      agentId: agent._id,
      "risk.color": "red",
      createdAt: { $gte: new Date(now - cfg.l4.repeatRedWindowMin * MIN) },
    }),
  ]);

  const fleet = await loadFleetContext(c);
  const risk = await evaluate({
    req: body,
    agent,
    mandate,
    registry,
    recent: { lastWindow, redRecent },
    config: cfg,
    fleet,
    enrichers: [
      fleetMemoryEnricher(c, registry),
      reputationEnricher(c, new Set(registry.map((m) => m._id))),
      similarScamEnricher(c),
    ],
  });

  // MONITOR mode (default): everything goes through; yellow / red raise alerts.
  // ENFORCE mode (per agent): red is blocked; a critical signal also freezes the agent.
  // A frozen agent (manual freeze / kill switch) is always blocked: that is an explicit human order.
  const enforced = !!agent.enforce;
  const frozen = agent.status === "frozen";
  const blocked = frozen || (enforced && risk.color === "red");
  const status: RequestStatus = blocked ? "blocked" : risk.color === "green" ? "passed" : "attention";

  const request: PaymentRequest = {
    _id: newId("req"),
    agentId: agent._id,
    mandateId: body.mandateId,
    merchant: body.merchant,
    amount: body.amount,
    currency: "USD",
    cart: body.cart,
    justification: body.justification,
    context: body.context,
    risk,
    status,
    enforced,
    fingerprint: cartFingerprint(body),
    counterfactual: risk.color === "green" ? undefined : { state: "pending" },
    createdAt: new Date(),
  };
  await c.requests.insertOne(request);
  await appendAudit(c, {
    type: "payment.evaluated",
    actor: agent._id,
    data: {
      requestId: request._id,
      merchant: body.merchant.domain,
      amount: body.amount,
      cart: body.cart.map((i) => `${i.qty}x ${i.description} @ ${i.unitPrice}`),
      color: risk.color,
      score: risk.score,
      status,
      signals: risk.signals.filter((x) => x.points > 0 || x.severity === "critical" || x.layer === "L0").map((x) => x.code),
      fingerprint: request.fingerprint,
    },
  });

  if (!blocked) {
    request.ticketId = await issueTicket(c, request);
    await c.requests.updateOne({ _id: request._id }, { $set: { ticketId: request.ticketId } });
  }

  if (!frozen) {
    if (risk.color === "green") await adjustReputation(c, agent._id, cfg.reputation.green);
    if (risk.color === "red") await adjustReputation(c, agent._id, cfg.reputation.red);
  }

  if (risk.color !== "green") {
    const top = [...risk.signals].sort(
      (a, b) => Number(b.severity === "critical") - Number(a.severity === "critical") || b.points - a.points,
    )[0];
    const verb = blocked ? "BLOCKED" : risk.color === "red" ? "RED" : "YELLOW";
    await addAlert(c, {
      agentId: agent._id,
      requestId: request._id,
      color: risk.color,
      severity: risk.critical ? "critical" : SEVERITY_FOR[risk.color],
      message: `${verb} · $${body.amount} at ${body.merchant.domain}: ${top?.message ?? "risk signals"}`,
    });
  }

  // COORDINATED_TARGETING → quarantine the merchant (shown on the dashboard's fleet view).
  const coordinated = risk.signals.find((s) => s.code === "COORDINATED_TARGETING");
  if (coordinated) {
    const domain = body.merchant.domain.toLowerCase();
    const res = await c.db.collection<{ _id: string }>("merchant_status").updateOne(
      { _id: domain },
      { $set: { status: "quarantined", reason: coordinated.message, at: new Date(), requestId: request._id } },
      { upsert: true },
    );
    if (res.upsertedCount || res.modifiedCount) {
      await addAlert(c, { agentId: agent._id, requestId: request._id, severity: "high", color: "red", message: `Merchant ${domain} QUARANTINED: ${coordinated.message}` });
    }
  }

  let freezeReason: string | null = null;
  if (enforced && !frozen && risk.color === "red") {
    if (risk.critical) {
      const crit = risk.signals.find((s) => s.severity === "critical");
      freezeReason = crit ? `${crit.code}: ${crit.message}` : "critical risk signal";
    } else if (redRecent + 1 >= 2) {
      freezeReason = "2 or more red requests within 10 minutes (enforce mode)";
    }
  }
  if (freezeReason) await freezeAgent(c, agent._id, freezeReason, request._id);

  return {
    requestId: request._id,
    color: risk.color,
    status,
    blocked,
    score: risk.score,
    ticketId: request.ticketId,
    reasons: risk.signals.map((s) => `[${s.layer}] ${s.code}: ${s.message}`),
    frozen: frozen || !!freezeReason,
  };
}

// ---------- merchant charge (L5) ----------

export async function chargeTicket(raw: unknown) {
  const b = raw as Partial<ChargeBody> | null;
  if (!b || !isStr(b.ticketId) || !isStr(b.merchantDomain) || !isNum(b.amount)) {
    throw new HttpError(400, "ticketId, merchantDomain, amount are required");
  }
  const charge: ChargeBody = {
    ticketId: b.ticketId,
    merchantDomain: b.merchantDomain.toLowerCase(),
    amount: b.amount,
  };
  const c = await cols();
  const ticket = await c.tickets.findOne({ _id: charge.ticketId });
  const agent = ticket ? await c.agents.findOne({ _id: ticket.agentId }) : null;
  const t0 = performance.now();
  const failures = authorizeCharge(charge, ticket, agent);
  const ms = performance.now() - t0;

  if (failures.length === 0) {
    // Atomic single-use: only one concurrent charge can flip used=false → true.
    const claimed = await c.tickets.findOneAndUpdate(
      { _id: charge.ticketId, used: false },
      { $set: { used: true, usedAt: new Date() } },
    );
    if (!claimed) {
      failures.push({
        layer: "L5",
        code: "L5_TICKET_USED",
        severity: "high",
        points: 0,
        message: "This single-use ticket was already used.",
      });
    }
  }

  // DOUBLE_CHARGE: a second charge for a request that was already charged (ticket replay / merchant retry).
  // Monitor mode: the money has moved, so record it and ask for a refund. Enforce mode: refuse it.
  const onlyReuse = failures.length > 0 && failures.every((f) => f.code === "L5_TICKET_USED");
  if (ticket && onlyReuse) {
    const request = await c.requests.findOne({ _id: ticket.requestId });
    if (request?.charged) {
      const accept = !agent?.enforce;
      const signal = {
        layer: "L5" as const,
        code: "DOUBLE_CHARGE",
        severity: "critical" as const,
        points: 0,
        message: `Duplicate charge: $${charge.amount} at ${charge.merchantDomain} for a request that was already charged${accept ? " (monitor mode: charge recorded, refund needed)" : " (enforce mode: refused)"}.`,
        evidence: `ticket ${ticket._id} first used ${ticket.usedAt ? new Date(ticket.usedAt).toISOString() : "earlier"}; charge #${(request.chargeCount ?? 1) + 1}`,
      };
      await c.requests.updateOne(
        { _id: request._id },
        {
          $push: { "risk.signals": signal },
          $set: { "risk.color": "red", "risk.critical": true, ...(request.status === "passed" || request.status === "cleared" ? { status: "attention" } : {}) },
          ...(accept ? { $inc: { chargeCount: 1 } } : {}),
        },
      );
      await addAlert(c, {
        agentId: ticket.agentId,
        requestId: request._id,
        severity: "critical",
        color: "red",
        message: `Duplicate charge — request refund: $${charge.amount} at ${charge.merchantDomain} was charged twice for the same request${accept ? "" : " (second charge refused, enforce mode)"}.`,
      });
      if (accept) {
        await Promise.all([
          c.mandates.updateOne({ _id: request.mandateId }, { $inc: { spent: charge.amount } }),
          c.agents.updateOne(
            { _id: ticket.agentId },
            { $push: { history: { amount: charge.amount, merchantDomain: ticket.merchantDomain, category: request.merchant.category, at: new Date() } } },
          ),
        ]);
        return { approved: true, duplicate: true, codes: ["DOUBLE_CHARGE"], chargeId: newId("ch"), last4: ticket.last4, amount: charge.amount, checkMs: ms };
      }
      return { approved: false, duplicate: true, codes: ["DOUBLE_CHARGE"], reasons: [signal.message], checkMs: ms };
    }
  }

  if (failures.length) {
    await addAlert(c, {
      agentId: ticket?.agentId ?? "unknown",
      requestId: ticket?.requestId,
      severity: "high",
      color: "red",
      message: `Charge refused at L5 ($${charge.amount} at ${charge.merchantDomain}): ${failures.map((f) => f.code).join(", ")}`,
    });
    return { approved: false, codes: failures.map((f) => f.code), reasons: failures.map((f) => f.message), checkMs: ms };
  }

  // Success: record spend and history.
  const t = ticket!;
  await appendAudit(c, { type: "payment.charged", actor: charge.merchantDomain, data: { requestId: t.requestId, ticketId: t._id, amount: charge.amount } });
  const request = await c.requests.findOne({ _id: t.requestId });
  const category = request?.merchant.category ?? "unknown";
  await Promise.all([
    request && c.mandates.updateOne({ _id: request.mandateId }, { $inc: { spent: charge.amount } }),
    c.agents.updateOne(
      { _id: t.agentId },
      { $push: { history: { amount: charge.amount, merchantDomain: t.merchantDomain, category, at: new Date() } } },
    ),
    c.requests.updateOne({ _id: t.requestId }, { $set: { charged: true }, $inc: { chargeCount: 1 } }),
  ]);
  // SaaS seats / licenses become company subscriptions (ALREADY_OWNED for later requests).
  if (request && category === "saas") {
    const agentDoc = await c.agents.findOne({ _id: t.agentId }, { projection: { departmentId: 1 } });
    for (const item of request.cart) {
      await c.db.collection<Subscription>("subscriptions").updateOne(
        { domain: t.merchantDomain, product: item.description },
        {
          $setOnInsert: { _id: newId("sub"), vendor: request.merchant.name, domain: t.merchantDomain, product: item.description, departmentId: agentDoc?.departmentId },
          $inc: { seats: item.qty },
        },
        { upsert: true },
      );
    }
  }
  return { approved: true, chargeId: newId("ch"), last4: t.last4, amount: charge.amount, checkMs: ms };
}

// ---------- human triage ----------

/** A human clears or flags a yellow / red request. Body action: "clear" | "flag". */
export async function reviewRequest(requestId: string, action: unknown, by = "dashboard") {
  const a = action === "approve" ? "clear" : action === "deny" ? "flag" : action;
  if (a !== "clear" && a !== "flag") throw new HttpError(400, 'action must be "clear" or "flag"');
  const c = await cols();
  const request = await c.requests.findOne({ _id: requestId });
  if (!request) throw new HttpError(404, "request not found");
  if (request.status === "cleared" || request.status === "flagged") {
    throw new HttpError(409, `request is already ${request.status}`);
  }
  if (request.status === "passed" && a === "clear") throw new HttpError(409, "request is green; nothing to clear");

  const status: RequestStatus = a === "clear" ? "cleared" : "flagged";
  const res = await c.requests.updateOne(
    { _id: requestId, status: request.status },
    { $set: { status, reviewedBy: by, reviewedAt: new Date() } },
  );
  if (res.modifiedCount === 0) throw new HttpError(409, "request was reviewed concurrently");
  await c.alerts.updateMany({ requestId }, { $set: { state: status } });
  await appendAudit(c, { type: "request.reviewed", actor: by, data: { requestId, action: a, status, color: request.risk.color } });

  if (request.risk.color === "yellow") {
    const R = RISK_CONFIG.reputation;
    await adjustReputation(c, request.agentId, a === "clear" ? R.humanClearedYellow : R.humanFlaggedYellow);
  }
  return { requestId, status };
}

export async function getRequestStatus(requestId: string) {
  const c = await cols();
  const r = await c.requests.findOne(
    { _id: requestId },
    { projection: { status: 1, ticketId: 1, risk: 1, amount: 1, merchant: 1 } },
  );
  if (!r) throw new HttpError(404, "request not found");
  return {
    requestId,
    status: r.status,
    ticketId: r.ticketId,
    score: r.risk.score,
    color: r.risk.color,
    amount: r.amount,
    merchant: r.merchant,
  };
}

export async function getRequestDetail(requestId: string) {
  const c = await cols();
  const request = await c.requests.findOne({ _id: requestId });
  if (!request) throw new HttpError(404, "request not found");
  const [agent, mandate] = await Promise.all([
    c.agents.findOne({ _id: request.agentId }, { projection: { history: 0 } }),
    c.mandates.findOne({ _id: request.mandateId }),
  ]);
  return { request, agent, mandate };
}

// ---------- freeze / kill switch / enforce ----------

export async function setAgentFrozen(agentId: string, freeze: boolean, reason?: string) {
  const c = await cols();
  const agent = await c.agents.findOne({ _id: agentId });
  if (!agent) throw new HttpError(404, "agent not found");
  if (freeze) {
    await freezeAgent(c, agentId, reason || "frozen manually from the dashboard");
  } else if (agent.status === "frozen") {
    await c.agents.updateOne({ _id: agentId }, { $set: { status: "active" }, $unset: { frozenReason: "" } });
    await addAlert(c, { agentId, severity: "info", message: `${agent.name} unfrozen by a human.` });
  }
  return c.agents.findOne({ _id: agentId });
}

export async function setAgentEnforce(agentId: string, enforce: boolean) {
  const c = await cols();
  const agent = await c.agents.findOne({ _id: agentId });
  if (!agent) throw new HttpError(404, "agent not found");
  await c.agents.updateOne({ _id: agentId }, { $set: { enforce } });
  await addAlert(c, {
    agentId,
    severity: "info",
    message: `${agent.name}: Enforce ${enforce ? "ON (red requests are blocked)" : "off (monitor, alert-only)"}.`,
  });
  return c.agents.findOne({ _id: agentId }, { projection: { history: 0 } });
}

export async function killSwitch() {
  const c = await cols();
  const reason = "GLOBAL KILL SWITCH activated";
  const res = await c.agents.updateMany(
    { status: { $ne: "frozen" } },
    { $set: { status: "frozen", frozenReason: reason } },
  );
  await addAlert(c, { agentId: "*", severity: "critical", color: "red", message: `${reason}: every agent frozen.` });
  return { frozen: res.modifiedCount };
}

// ---------- Intent Mandates ----------

export async function createMandate(raw: unknown) {
  const b = raw as Record<string, unknown> | null;
  if (!b || !isStr(b.agentId) || !isStr(b.task) || !isNum(b.budget) || !Array.isArray(b.allowedCategories)) {
    throw new HttpError(400, "agentId, task, budget, allowedCategories are required");
  }
  const c = await cols();
  if (!(await c.agents.findOne({ _id: b.agentId }))) throw new HttpError(404, "agent not found");
  const hours = isNum(b.expiresInHours) ? b.expiresInHours : 24;
  const mandate = {
    _id: newId("m"),
    agentId: b.agentId,
    task: b.task,
    budget: b.budget,
    allowedCategories: (b.allowedCategories as unknown[]).map((x) => String(x).toLowerCase()),
    spent: 0,
    expiresAt: new Date(Date.now() + hours * 60 * MIN),
    createdBy: isStr(b.createdBy) ? b.createdBy : "dashboard",
  };
  await c.mandates.insertOne(mandate);
  await appendAudit(c, { type: "mandate.created", actor: mandate.createdBy, data: { mandateId: mandate._id, agentId: mandate.agentId, task: mandate.task, budget: mandate.budget } });
  return mandate;
}

/** Mark an Intent Mandate fulfilled (only once something was actually charged against it). */
export async function fulfillMandate(mandateId: string) {
  const c = await cols();
  const m = await c.mandates.findOne({ _id: mandateId });
  if (!m) throw new HttpError(404, "Intent Mandate not found");
  const charged = await c.requests.countDocuments({ mandateId, charged: true });
  if (!charged) throw new HttpError(409, "nothing was charged against this Intent Mandate");
  if (!m.fulfilled) {
    await c.mandates.updateOne({ _id: mandateId }, { $set: { fulfilled: true, fulfilledAt: new Date() } });
    await appendAudit(c, { type: "mandate.fulfilled", actor: m.agentId, data: { mandateId } });
  }
  return { mandateId, fulfilled: true };
}

// ---------- dashboard feed ----------

export async function getFeed() {
  const c = await cols();
  const [requests, agents, mandates, alerts, stats] = await Promise.all([
    c.requests
      .find({}, { projection: { "context.visitedPages.text": 0, "context.visitedPages.html": 0, "context.reasoningTrace": 0 } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    c.agents.find({}, { projection: { history: 0 } }).sort({ _id: 1 }).toArray(),
    c.mandates.find({ expiresAt: { $gt: new Date() } }).toArray(),
    c.alerts.find({}).sort({ createdAt: -1 }).limit(30).toArray(),
    dashboardStats(c), // MongoDB aggregation pipelines
  ]);

  const agentCards = (agents as Omit<Agent, "history">[]).map((a) => {
    const ms = mandates.filter((m) => m.agentId === a._id);
    return {
      ...a,
      mandates: ms.map((m) => ({
        _id: m._id,
        task: m.task,
        budget: m.budget,
        spent: m.spent,
        remaining: m.budget - m.spent,
        fulfilled: !!m.fulfilled,
      })),
    };
  });

  return { requests, agents: agentCards, alerts, stats, serverTime: new Date() };
}

export async function getAgentDetail(agentId: string) {
  const c = await cols();
  const agent = await c.agents.findOne({ _id: agentId });
  if (!agent) throw new HttpError(404, "agent not found");
  const [mandates, requests] = await Promise.all([
    c.mandates.find({ agentId }).toArray(),
    c.requests
      .find({ agentId }, { projection: { "context.visitedPages.text": 0, "context.visitedPages.html": 0, "context.reasoningTrace": 0 } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
  ]);
  return { agent, mandates, requests };
}
