import { cardProvider } from "./cards/provider";
import { cols, newId, type Collections } from "./db";
import { evaluate } from "./risk/engine";
import { authorizeCharge } from "./risk/l5-authorization";
import { clampTrust, TRUST_DELTA } from "./risk/trust";
import type {
  Agent,
  ChargeBody,
  PayRequestBody,
  PayResponse,
  PaymentRequest,
  RequestStatus,
  Severity,
} from "./types";

const MIN = 60 * 1000;
const TICKET_TTL_MS = 10 * MIN;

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

export function parsePayBody(raw: unknown): PayRequestBody {
  const b = raw as Partial<PayRequestBody> | null;
  if (!b || typeof b !== "object") throw new HttpError(400, "body must be a JSON object");
  if (!isStr(b.agentId)) throw new HttpError(400, "agentId is required");
  if (!isStr(b.mandateId)) throw new HttpError(400, "mandateId is required");
  const m = b.merchant;
  if (!m || !isStr(m.name) || !isStr(m.domain) || !isStr(m.category)) {
    throw new HttpError(400, "merchant {name, domain, category} is required");
  }
  if (!isNum(b.amount) || b.amount <= 0) throw new HttpError(400, "amount must be a positive number");
  if (!Array.isArray(b.items) || !b.items.length) throw new HttpError(400, "items must be a non-empty array");
  for (const i of b.items) {
    if (!i || !isStr(i.description) || !isNum(i.qty) || !isNum(i.unitPrice)) {
      throw new HttpError(400, "each item needs description, qty, unitPrice");
    }
  }
  const pages = Array.isArray(b.context?.visitedPages) ? b.context.visitedPages : [];
  return {
    agentId: b.agentId,
    mandateId: b.mandateId,
    merchant: { name: m.name, domain: m.domain.toLowerCase(), category: m.category.toLowerCase() },
    amount: b.amount,
    items: b.items.map((i) => ({
      description: i.description,
      qty: i.qty,
      unitPrice: i.unitPrice,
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
          fetchedAt: p.fetchedAt ? new Date(p.fetchedAt) : new Date(),
        })),
      reasoningTrace: typeof b.context?.reasoningTrace === "string" ? b.context.reasoningTrace : "",
    },
  };
}

// ---------- helpers ----------

async function addAlert(
  c: Collections,
  a: { agentId: string; requestId?: string; severity: Severity; message: string },
) {
  await c.alerts.insertOne({ _id: newId("alt"), createdAt: new Date(), ...a });
}

async function adjustTrust(c: Collections, agentId: string, delta: number) {
  const agent = await c.agents.findOne({ _id: agentId });
  if (!agent) return;
  await c.agents.updateOne({ _id: agentId }, { $set: { trust: clampTrust(agent.trust + delta) } });
}

/** Freeze an agent (idempotent). Applies the trust penalty and raises a critical alert. */
export async function freezeAgent(c: Collections, agentId: string, reason: string, requestId?: string) {
  const res = await c.agents.updateOne(
    { _id: agentId, status: { $ne: "frozen" } },
    { $set: { status: "frozen", frozenReason: reason } },
  );
  if (res.modifiedCount === 0) return false;
  await adjustTrust(c, agentId, TRUST_DELTA.freeze);
  const agent = await c.agents.findOne({ _id: agentId });
  await addAlert(c, {
    agentId,
    requestId,
    severity: "critical",
    message: `${agent?.name ?? agentId} FROZEN — ${reason}`,
  });
  return true;
}

async function issueTicket(c: Collections, request: PaymentRequest) {
  const expiresAt = new Date(Date.now() + TICKET_TTL_MS);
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

// ---------- agent pays ----------

export async function processPayment(body: PayRequestBody): Promise<PayResponse> {
  const c = await cols();
  const agent = await c.agents.findOne({ _id: body.agentId });
  if (!agent) throw new HttpError(404, `unknown agent ${body.agentId}`);
  const now = Date.now();
  const [mandate, registry, last5min, declinesLast10min] = await Promise.all([
    c.mandates.findOne({ _id: body.mandateId }),
    c.merchants.find({}).toArray(),
    c.requests.countDocuments({ agentId: agent._id, createdAt: { $gte: new Date(now - 5 * MIN) } }),
    c.requests.countDocuments({
      agentId: agent._id,
      status: "declined",
      createdAt: { $gte: new Date(now - 10 * MIN) },
    }),
  ]);

  const risk = await evaluate({
    req: body,
    agent,
    mandate,
    registry,
    recent: { last5min, declinesLast10min },
  });

  // Auto-freeze: 2+ declines within 10 minutes (this one included).
  let freezeReason: string | null = null;
  if (risk.freeze) {
    const crit = risk.signals.find((s) => s.severity === "critical");
    freezeReason = crit ? `${crit.code}: ${crit.message}` : "critical risk signal";
  } else if (risk.decision === "decline" && declinesLast10min + 1 >= 2 && agent.status !== "frozen") {
    freezeReason = "2 or more declined payment requests within 10 minutes";
    risk.freeze = true;
  }

  const status: RequestStatus =
    risk.decision === "approve" ? "approved" : risk.decision === "review" ? "pending_review" : "declined";

  const request: PaymentRequest = {
    _id: newId("req"),
    agentId: agent._id,
    mandateId: body.mandateId,
    merchant: body.merchant,
    amount: body.amount,
    currency: "USD",
    items: body.items,
    justification: body.justification,
    context: body.context,
    risk,
    status,
    createdAt: new Date(),
    decidedAt: risk.decision === "review" ? undefined : new Date(),
    decidedBy: risk.decision === "review" ? undefined : "engine",
  };
  await c.requests.insertOne(request);

  if (risk.decision === "approve") {
    request.ticketId = await issueTicket(c, request);
    await c.requests.updateOne({ _id: request._id }, { $set: { ticketId: request.ticketId } });
  } else if (risk.decision === "decline") {
    if (agent.status !== "frozen") await adjustTrust(c, agent._id, TRUST_DELTA.engineDeclined);
    const top = [...risk.signals].sort((a, b) => b.points - a.points)[0];
    await addAlert(c, {
      agentId: agent._id,
      requestId: request._id,
      severity: risk.freeze ? "critical" : "high",
      message: `Declined $${body.amount} at ${body.merchant.domain}: ${top?.message ?? "policy violation"}`,
    });
    if (freezeReason) await freezeAgent(c, agent._id, freezeReason, request._id);
  }

  return {
    requestId: request._id,
    decision: risk.decision,
    status,
    score: risk.score,
    ticketId: request.ticketId,
    reasons: risk.signals.map((s) => `[${s.layer}] ${s.code}: ${s.message}`),
    frozen: risk.freeze || agent.status === "frozen",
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

  if (failures.length) {
    await addAlert(c, {
      agentId: ticket?.agentId ?? "unknown",
      requestId: ticket?.requestId,
      severity: "high",
      message: `Charge blocked at L5 ($${charge.amount} at ${charge.merchantDomain}): ${failures.map((f) => f.code).join(", ")}`,
    });
    if (ticket && agent && agent.status !== "frozen") {
      await freezeAgent(c, agent._id, `charge failed authorization (${failures[0].code})`, ticket.requestId);
    }
    return { approved: false, codes: failures.map((f) => f.code), reasons: failures.map((f) => f.message), checkMs: ms };
  }

  // Success: record spend, history, and earned trust.
  const t = ticket!;
  const request = await c.requests.findOne({ _id: t.requestId });
  const category = request?.merchant.category ?? "unknown";
  await Promise.all([
    request && c.mandates.updateOne({ _id: request.mandateId }, { $inc: { spent: charge.amount } }),
    c.agents.updateOne(
      { _id: t.agentId },
      { $push: { history: { amount: charge.amount, merchantDomain: t.merchantDomain, category, at: new Date() } } },
    ),
    c.requests.updateOne({ _id: t.requestId }, { $set: { charged: true } }),
  ]);
  await adjustTrust(c, t.agentId, TRUST_DELTA.chargedClean);
  return { approved: true, chargeId: newId("ch"), last4: t.last4, amount: charge.amount, checkMs: ms };
}

// ---------- human review ----------

export async function decideRequest(requestId: string, action: unknown) {
  if (action !== "approve" && action !== "deny") throw new HttpError(400, 'action must be "approve" or "deny"');
  const c = await cols();
  const request = await c.requests.findOne({ _id: requestId });
  if (!request) throw new HttpError(404, "request not found");
  if (request.status !== "pending_review") throw new HttpError(409, `request is already ${request.status}`);

  const status: RequestStatus = action === "approve" ? "approved_by_human" : "denied_by_human";
  const res = await c.requests.updateOne(
    { _id: requestId, status: "pending_review" },
    { $set: { status, decidedBy: "human", decidedAt: new Date() } },
  );
  if (res.modifiedCount === 0) throw new HttpError(409, "request was decided concurrently");

  let ticketId: string | undefined;
  if (action === "approve") {
    ticketId = await issueTicket(c, request);
    await c.requests.updateOne({ _id: requestId }, { $set: { ticketId } });
    await adjustTrust(c, request.agentId, TRUST_DELTA.humanApproved);
  } else {
    await adjustTrust(c, request.agentId, TRUST_DELTA.humanDenied);
  }
  return { requestId, status, ticketId };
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
    decision: r.risk.decision,
    amount: r.amount,
    merchant: r.merchant,
  };
}

// ---------- freeze / kill switch ----------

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

export async function killSwitch() {
  const c = await cols();
  const reason = "GLOBAL KILL SWITCH activated";
  const res = await c.agents.updateMany(
    { status: { $ne: "frozen" } },
    { $set: { status: "frozen", frozenReason: reason } },
  );
  await addAlert(c, { agentId: "*", severity: "critical", message: `${reason}: every agent frozen.` });
  return { frozen: res.modifiedCount };
}

// ---------- mandates ----------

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
  return mandate;
}

// ---------- dashboard feed ----------

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function getFeed() {
  const c = await cols();
  const today = startOfToday();
  const [requests, agents, mandates, alerts, todays] = await Promise.all([
    c.requests
      .find({}, { projection: { "context.visitedPages.text": 0, "context.reasoningTrace": 0 } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    c.agents.find({}, { projection: { history: 0 } }).sort({ _id: 1 }).toArray(),
    c.mandates.find({ expiresAt: { $gt: new Date() } }).toArray(),
    c.alerts.find({}).sort({ createdAt: -1 }).limit(30).toArray(),
    c.requests
      .find({ createdAt: { $gte: today } }, { projection: { status: 1, amount: 1, charged: 1 } })
      .toArray(),
  ]);

  const stats = {
    spendToday: todays.filter((r) => r.charged).reduce((s, r) => s + r.amount, 0),
    approved: todays.filter((r) => r.status === "approved" || r.status === "approved_by_human").length,
    held: todays.filter((r) => r.status === "pending_review").length,
    declined: todays.filter((r) => r.status === "declined" || r.status === "denied_by_human").length,
  };

  const agentCards = (agents as Omit<Agent, "history">[]).map((a) => {
    const ms = mandates.filter((m) => m.agentId === a._id);
    return {
      ...a,
      mandates: ms.map((m) => ({ _id: m._id, task: m.task, budget: m.budget, spent: m.spent, remaining: m.budget - m.spent })),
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
      .find({ agentId }, { projection: { "context.visitedPages.text": 0, "context.reasoningTrace": 0 } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
  ]);
  return { agent, mandates, requests };
}
