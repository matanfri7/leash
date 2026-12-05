/**
 * Bridge between the real risk engine (/api/feed) and the demo fleet UI.
 * Engine requests become Purchase rows on the fleet agent mapped in BE_PRIMARY.
 */
import type { Color, PaymentRequest, RequestStatus, Signal } from "@/lib/types";
import { BE_PRIMARY, type Purchase } from "./fleet";

export type FeedAgent = {
  _id: string;
  name: string;
  status: "active" | "frozen";
  frozenReason?: string;
  enforce: boolean;
  reputation: number;
};

export type Feed = {
  /** "engine" = Mongo risk engine; "demo" = client fleet only (no Mongo). */
  mode?: "engine" | "demo";
  requests: PaymentRequest[];
  agents: FeedAgent[];
  serverTime: string;
};

export function fleetIdFor(beAgentId: string): string {
  return BE_PRIMARY[beAgentId] ?? beAgentId;
}

/** Backend status → the three states the fleet UI knows. */
export function uiStatus(s: RequestStatus): Purchase["status"] {
  if (s === "attention") return "held";
  if (s === "flagged" || s === "blocked") return "declined";
  return "approved"; // passed, cleared
}

function topSignals(signals: Signal[]): Signal[] {
  return [...signals]
    .filter((s) => s.points > 0 || s.severity === "critical")
    .sort(
      (a, b) =>
        (b.severity === "critical" ? 1 : 0) - (a.severity === "critical" ? 1 : 0) || b.points - a.points,
    )
    .slice(0, 3);
}

export function requestToPurchase(r: PaymentRequest): Purchase {
  const top = topSignals(r.risk?.signals ?? []);
  const cart = (r.cart ?? [])
    .map((i) => `${i.qty} × ${i.description}`)
    .join(", ");
  return {
    id: r._id,
    agentId: fleetIdFor(r.agentId),
    merchant: r.merchant?.domain ?? "unknown",
    amount: r.amount,
    status: uiStatus(r.status),
    at: new Date(r.createdAt).getTime(),
    live: {
      requestId: r._id,
      beAgentId: r.agentId,
      score: r.risk?.score ?? 0,
      color: (r.risk?.color ?? "green") as Color,
      beStatus: r.status,
      reasons: top.map((s) => s.message),
      codes: top.map((s) => s.code),
      cart,
    },
  };
}
