export type Decision = "approve" | "review" | "decline";
export type Severity = "info" | "low" | "medium" | "high" | "critical";
export type Layer = "L0" | "L1" | "L2" | "L3" | "L4" | "L5";

export interface Policy {
  perTxLimit: number; // USD
  dailyLimit: number;
  blockedCategories: string[]; // e.g. ["gift_cards", "crypto", "gambling"]
  blockedDomains: string[];
}

export interface HistoryItem {
  amount: number;
  merchantDomain: string;
  category: string;
  at: Date;
}

export interface Agent {
  _id: string;
  name: string;
  purpose: string;
  status: "active" | "frozen";
  frozenReason?: string;
  policy: Policy;
  trust: number; // 0–100, starts at 50
  history: HistoryItem[];
}

export interface Mandate {
  _id: string;
  agentId: string;
  task: string; // human-written, trusted
  budget: number;
  allowedCategories: string[];
  spent: number;
  expiresAt: Date;
  createdBy: string;
}

export interface VisitedPage {
  url: string;
  domain: string;
  text: string;
  fetchedAt: Date;
}

export interface Merchant {
  name: string;
  domain: string;
  category: string;
}

export interface LineItem {
  description: string;
  qty: number;
  unitPrice: number;
  category?: string;
}

export type RequestStatus =
  | "approved"
  | "pending_review"
  | "declined"
  | "denied_by_human"
  | "approved_by_human";

export interface Signal {
  layer: Layer;
  code: string; // e.g. "LOOKALIKE_DOMAIN"
  severity: Severity;
  points: number;
  message: string; // plain English, shown on dashboard
  evidence?: string; // snippet, e.g. the injected text
}

export interface RiskResult {
  score: number;
  decision: Decision;
  signals: Signal[];
  freeze: boolean;
  reviewAt?: number;
}

export interface PaymentRequest {
  _id: string;
  agentId: string;
  mandateId: string;
  merchant: Merchant;
  amount: number;
  currency: "USD";
  items: LineItem[];
  justification: string; // agent-written, UNTRUSTED
  context: { visitedPages: VisitedPage[]; reasoningTrace: string }; // attached by harness
  risk: RiskResult;
  status: RequestStatus;
  ticketId?: string;
  charged?: boolean;
  createdAt: Date;
  decidedAt?: Date;
  decidedBy?: "engine" | "human";
}

export interface Ticket {
  // single-use card equivalent
  _id: string;
  requestId: string;
  agentId: string;
  merchantDomain: string;
  amountCap: number;
  expiresAt: Date;
  used: boolean;
  usedAt?: Date;
  last4?: string;
}

export interface Alert {
  _id: string;
  agentId: string;
  requestId?: string;
  severity: Severity;
  message: string;
  createdAt: Date;
}

/** Known-merchant registry entry (L2). */
export interface RegistryMerchant {
  _id: string; // domain
  name: string;
  brand: string; // brand token used for lookalike detection
  category: string;
}

/** Shape the agent harness POSTs to /api/pay. */
export interface PayRequestBody {
  agentId: string;
  mandateId: string;
  merchant: Merchant;
  amount: number;
  items: LineItem[];
  justification: string;
  context: { visitedPages: VisitedPage[]; reasoningTrace: string };
}

export interface PayResponse {
  requestId: string;
  decision: Decision;
  status: RequestStatus;
  score: number;
  ticketId?: string;
  reasons: string[];
  frozen: boolean;
}

export interface ChargeBody {
  ticketId: string;
  merchantDomain: string;
  amount: number;
}
