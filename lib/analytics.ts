/**
 * Dashboard statistics as MongoDB aggregation pipelines (sponsor: MongoDB Atlas):
 *   - today's spend and color counts           ($match → $facet → $group)
 *   - spend per agent today                    ($match → $group → $lookup agents)
 *   - top risky merchants (last 7 days)        ($match → $group → $addFields → $sort)
 */
import type { Collections } from "./db";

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
