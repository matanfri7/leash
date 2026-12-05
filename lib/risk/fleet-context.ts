/**
 * Fleet context: what the rest of the fleet has been doing. Prefetched once per request by
 * lib/payments.ts (loadFleetContext) so the L6 / L7 layers stay pure and testable.
 */
import type { CartItem, Color, HistoryItem, Merchant, Policy, RequestStatus } from "../types";

export interface FleetRequest {
  _id: string;
  agentId: string;
  mandateId: string;
  merchant: Merchant;
  amount: number;
  cart: CartItem[];
  fingerprint?: string;
  charged?: boolean;
  status: RequestStatus;
  color: Color;
  createdAt: Date;
}

export interface Subscription {
  _id: string;
  vendor: string;
  domain: string;
  product: string;
  seats?: number;
  departmentId?: string;
  renewsAt?: Date;
}

export interface Department {
  _id: string;
  name: string;
  monthlyBudget: number;
  /** Spend this month booked before the demo data (so budgets look realistic). */
  priorSpendThisMonth: number;
}

export interface FleetAgent {
  _id: string;
  name: string;
  departmentId?: string;
  policy: Policy;
  history: HistoryItem[];
}

export interface FleetContext {
  now: Date;
  /** All agents' requests from the last 30 days (excluding the one being evaluated), newest first. */
  requests: FleetRequest[];
  subscriptions: Subscription[];
  departments: Department[];
  agents: FleetAgent[];
  /** Merchants under quarantine (COORDINATED_TARGETING). */
  quarantined: string[];
}

export function emptyFleet(now = new Date()): FleetContext {
  return { now, requests: [], subscriptions: [], departments: [], agents: [], quarantined: [] };
}
