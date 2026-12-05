/**
 * Dashboard statistics as MongoDB aggregation pipelines (sponsor: MongoDB Atlas):
 *   - today's spend and color counts           ($match → $facet → $group)
 *   - spend per agent today                    ($match → $group → $lookup agents)
 *   - top risky merchants (last 7 days)        ($match → $group → $addFields → $sort)
 *   - fleet view: spend per agent / department ($lookup agents) / merchant ($lookup merchant_status)
 */
import type { Collections } from "./db";
import type { Department } from "./risk/fleet-context";
import { spendDrift } from "./risk/l7-fleet";
import { RISK_CONFIG, type RiskConfig } from "./risk/risk-config";

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export interface DashboardStats {
  spendToday: number;
  green: number;
  yellow: number;
  red: number;
  spendPerAgent: { agentId: string; name: string; spend: number; requests: number; red: number }[];
  topRiskyMerchants: { domain: string; name: string; requests: number; avgScore: number; maxScore: number; red: number; yellow: number; agents: number; last: Date }[];
}

export async function dashboardStats(c: Collections): Promise<DashboardStats> {
  const today = startOfToday();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);

  const [todayFacet] = await c.requests
    .aggregate<{ colors: { _id: string; n: number }[]; spend: { total: number }[]; perAgent: DashboardStats["spendPerAgent"] }>([
      { $match: { createdAt: { $gte: today } } },
      {
        $facet: {
          colors: [{ $group: { _id: "$risk.color", n: { $sum: 1 } } }],
          spend: [
            { $match: { charged: true } },
            { $group: { _id: null, total: { $sum: { $multiply: ["$amount", { $ifNull: ["$chargeCount", 1] }] } } } },
          ],
          perAgent: [
            {
              $group: {
                _id: "$agentId",
                spend: { $sum: { $cond: ["$charged", { $multiply: ["$amount", { $ifNull: ["$chargeCount", 1] }] }, 0] } },
                requests: { $sum: 1 },
                red: { $sum: { $cond: [{ $eq: ["$risk.color", "red"] }, 1, 0] } },
              },
            },
            { $lookup: { from: "agents", localField: "_id", foreignField: "_id", as: "agent" } },
            { $project: { _id: 0, agentId: "$_id", name: { $ifNull: [{ $first: "$agent.name" }, "$_id"] }, spend: 1, requests: 1, red: 1 } },
            { $sort: { spend: -1 } },
          ],
        },
      },
    ])
    .toArray();

  const topRiskyMerchants = await c.requests
    .aggregate<DashboardStats["topRiskyMerchants"][number]>([
      { $match: { createdAt: { $gte: weekAgo } } },
      {
        $group: {
          _id: "$merchant.domain",
          name: { $last: "$merchant.name" },
          requests: { $sum: 1 },
          avgScore: { $avg: "$risk.score" },
          maxScore: { $max: "$risk.score" },
          red: { $sum: { $cond: [{ $eq: ["$risk.color", "red"] }, 1, 0] } },
          yellow: { $sum: { $cond: [{ $eq: ["$risk.color", "yellow"] }, 1, 0] } },
          agentSet: { $addToSet: "$agentId" },
          last: { $max: "$createdAt" },
        },
      },
      { $match: { $or: [{ red: { $gt: 0 } }, { yellow: { $gt: 0 } }] } },
      { $addFields: { domain: "$_id", agents: { $size: "$agentSet" }, avgScore: { $round: ["$avgScore", 0] } } },
      { $sort: { red: -1, avgScore: -1 } },
      { $limit: 5 },
      { $project: { _id: 0, agentSet: 0 } },
    ])
    .toArray();

  const count = (color: string) => todayFacet?.colors.find((x) => x._id === color)?.n ?? 0;
  return {
    spendToday: todayFacet?.spend[0]?.total ?? 0,
    green: count("green"),
    yellow: count("yellow"),
    red: count("red"),
    spendPerAgent: todayFacet?.perAgent ?? [],
    topRiskyMerchants,
  };
}

// ───────────────────────────── fleet view ─────────────────────────────

export interface FleetView {
  perAgent: { agentId: string; name: string; departmentId?: string; spend: number; requests: number; red: number; yellow: number; driftRatio: number | null; drifting: boolean; reputation: number }[];
  perDepartment: { _id: string; name: string; monthlyBudget: number; spent: number; pct: number }[];
  perMerchant: { domain: string; name: string; spend: number; requests: number; agents: number; red: number; quarantined: boolean }[];
  quarantined: { _id: string; reason: string; at: Date; requestId?: string }[];
}

/** Fleet view: spend per agent / department / merchant this month (aggregation pipelines), quarantine, drift. */
export async function fleetView(c: Collections): Promise<FleetView> {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const charged = { $cond: ["$charged", { $multiply: ["$amount", { $ifNull: ["$chargeCount", 1] }] }, 0] };

  const [perAgentRaw, perDeptRaw, perMerchant, quarantined, agents, departments] = await Promise.all([
    c.requests
      .aggregate<{ _id: string; spend: number; requests: number; red: number; yellow: number }>([
        { $match: { createdAt: { $gte: monthStart } } },
        {
          $group: {
            _id: "$agentId",
            spend: { $sum: charged },
            requests: { $sum: 1 },
            red: { $sum: { $cond: [{ $eq: ["$risk.color", "red"] }, 1, 0] } },
            yellow: { $sum: { $cond: [{ $eq: ["$risk.color", "yellow"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
    c.requests
      .aggregate<{ _id: string; spent: number }>([
        { $match: { createdAt: { $gte: monthStart }, charged: true } },
        { $lookup: { from: "agents", localField: "agentId", foreignField: "_id", as: "agent" } },
        { $group: { _id: { $first: "$agent.departmentId" }, spent: { $sum: charged } } },
      ])
      .toArray(),
    c.requests
      .aggregate<FleetView["perMerchant"][number]>([
        { $match: { createdAt: { $gte: monthStart } } },
        {
          $group: {
            _id: "$merchant.domain",
            name: { $last: "$merchant.name" },
            spend: { $sum: charged },
            requests: { $sum: 1 },
            agentSet: { $addToSet: "$agentId" },
            red: { $sum: { $cond: [{ $eq: ["$risk.color", "red"] }, 1, 0] } },
          },
        },
        { $lookup: { from: "merchant_status", localField: "_id", foreignField: "_id", as: "status" } },
        {
          $project: {
            _id: 0,
            domain: "$_id",
            name: 1,
            spend: 1,
            requests: 1,
            red: 1,
            agents: { $size: "$agentSet" },
            quarantined: { $eq: [{ $first: "$status.status" }, "quarantined"] },
          },
        },
        { $sort: { spend: -1 } },
        { $limit: 10 },
      ])
      .toArray(),
    c.db.collection<{ _id: string; reason: string; at: Date; requestId?: string; status: string }>("merchant_status").find({ status: "quarantined" }).toArray(),
    c.agents.find({}).toArray(),
    c.db.collection<Department>("departments").find({}).toArray(),
  ]);

  const now = new Date();
  const perAgent = agents.map((a) => {
    const row = perAgentRaw.find((r) => r._id === a._id);
    const d = spendDrift(a.history, now, RISK_CONFIG as RiskConfig);
    return {
      agentId: a._id,
      name: a.name,
      departmentId: a.departmentId,
      spend: row?.spend ?? 0,
      requests: row?.requests ?? 0,
      red: row?.red ?? 0,
      yellow: row?.yellow ?? 0,
      driftRatio: d ? Math.round(d.ratio * 100) / 100 : null,
      drifting: !!d?.drifting,
      reputation: a.reputation,
    };
  });
  const perDepartment = departments.map((d) => {
    const spent = d.priorSpendThisMonth + (perDeptRaw.find((x) => x._id === d._id)?.spent ?? 0);
    return { _id: d._id, name: d.name, monthlyBudget: d.monthlyBudget, spent, pct: Math.round((spent / d.monthlyBudget) * 100) };
  });
  return { perAgent, perDepartment, perMerchant, quarantined };
}
