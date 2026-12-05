/**
 * Naming follows AP2 (Agent Payments Protocol):
 *   Intent Mandate  the human-written task + budget an agent works under (trusted)
 *   Cart            the line items of one payment request (agent-built, untrusted)
 */

export type Color = "green" | "yellow" | "red";
export type Severity = "info" | "low" | "medium" | "high" | "critical";
/** L0 policy · L1 mandate · L2 merchant · L3 manipulation · L4 behavior · L5 charge · L6 duplicates · L7 fleet · MEM fleet memory */
export type Layer = "L0" | "L1" | "L2" | "L3" | "L4" | "L5" | "L6" | "L7" | "MEM";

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
  departmentId?: string;
  status: "active" | "frozen";
  frozenReason?: string;
  /** Enforce mode: red requests are blocked. Off by default (monitor / alert-only). */
  enforce: boolean;
  policy: Policy;
  /** Agent Reputation 0–100, starts at 50. Sets the yellow threshold. */
  reputation: number;
  history: HistoryItem[];
}

/** AP2 Intent Mandate. */
export interface IntentMandate {
  _id: string;
  agentId: string;
  task: string; // human-written, trusted
  budget: number;
  allowedCategories: string[];
  spent: number;
  expiresAt: Date;
  createdBy: string;
  /** Set by the agent's finish() after a successful checkout. */
  fulfilled?: boolean;
  fulfilledAt?: Date;
}
/** @deprecated use IntentMandate */
export type Mandate = IntentMandate;

export interface VisitedPage {
  url: string;
  domain: string;
  text: string;
  /** Raw HTML as fetched by the harness (hidden-text detection, forensic trail). */
  html?: string;
  fetchedAt: Date;
}

export interface Merchant {
  name: string;
  domain: string;
  category: string;
}

/** One AP2 cart line item. */
export interface CartItem {
  description: string;
  qty: number;
  unitPrice: number;
  category?: string;
}
/** @deprecated use CartItem */
export type LineItem = CartItem;

export type RequestStatus =
  | "passed" // green: went through
  | "attention" // yellow / red in monitor mode: went through, needs a human look
  | "cleared" // a human looked and cleared it
  | "flagged" // a human marked it suspicious
  | "blocked"; // red in enforce mode, or agent frozen

export interface SignalLink {
  label: string;
  href: string;
}

export interface Signal {
  layer: Layer;
  code: string; // e.g. "LOOKALIKE_DOMAIN"
  severity: Severity;
  points: number;
  message: string; // plain English, shown on dashboard
  evidence?: string; // snippet, e.g. the injected text
  /** Cart line this signal is about (index into cart). */
  itemIndex?: number;
  links?: SignalLink[];
  /** Integration that produced it (cognee, youcom, vector, …). */
  source?: string;
}

/** Where a cart item / the merchant / the amount first came from. */
export interface ProvenanceEntry {
  target: "item" | "merchant" | "amount";
  itemIndex?: number;
  label: string;
  source: "mandate" | "page" | "none";
  url?: string;
  snippet?: string;
  /** The source page carries an injection signal. */
  tainted?: boolean;
}

export interface RiskResult {
  score: number;
  color: Color;
  signals: Signal[];
  yellowAt: number;
  redAt: number;
  /** A core LLM check failed (fail closed → at least yellow). */
  coreFailed?: boolean;
  /** Critical signal present (freezes the agent in enforce mode). */
  critical: boolean;
  provenance?: ProvenanceEntry[];
}

export interface PaymentRequest {
  _id: string;
  agentId: string;
  /** AP2 Intent Mandate id. */
  mandateId: string;
  merchant: Merchant;
  amount: number;
  currency: "USD";
  /** AP2 Cart. */
  cart: CartItem[];
  justification: string; // agent-written, UNTRUSTED
  context: { visitedPages: VisitedPage[]; reasoningTrace: string }; // attached by harness
  risk: RiskResult;
  status: RequestStatus;
  /** Enforce mode was on for this agent when it was evaluated. */
  enforced: boolean;
  fingerprint?: string;
  ticketId?: string;
  charged?: boolean;
  chargeCount?: number;
  counterfactual?: { state: "pending" | "done" | "skipped" | "failed"; note?: string };
  evidencePath?: string;
  evidenceStore?: "archil" | "archil-mount" | "local";
  createdAt: Date;
  reviewedAt?: Date;
  reviewedBy?: string;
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
  color?: Color;
  severity: Severity;
  message: string;
  createdAt: Date;
  /** Triage state (dashboard / MCP). */
  state?: "open" | "cleared" | "flagged";
}

/** A remembered red incident (fleet memory: Cognee + MongoDB mirror). */
export interface FraudIncident {
  _id: string; // "inc_…"
  requestId: string;
  agentId: string;
  agentName: string;
  domain: string;
  /** Brand the domain imitates (lookalike), if any. */
  brand?: string;
  /** Injected instructions found on the pages (normalized hash + text). */
  injectedTexts: string[];
  injectionHashes: string[];
  cart: string[];
  signals: string[];
  at: Date;
  cognee: "synced" | "mirror-only";
  /** Later requests this incident caught. */
  protected?: { requestId: string; agentId: string; at: Date }[];
}

/** Known-merchant registry entry (L2). */
export interface RegistryMerchant {
  _id: string; // domain
  name: string;
  brand: string; // brand token used for lookalike detection
  category: string;
}

/** Shape the agent harness POSTs to /api/pay. `cart` (AP2) is preferred; `items` is accepted. */
export interface PayRequestBody {
  agentId: string;
  mandateId: string;
  merchant: Merchant;
  amount: number;
  cart: CartItem[];
  justification: string;
  context: { visitedPages: VisitedPage[]; reasoningTrace: string };
}

export interface PayResponse {
  requestId: string;
  color: Color;
  status: RequestStatus;
  blocked: boolean;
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
