/**
 * Onboarding import: a company's past card transactions, from any source, in one shape.
 * The demo uses CsvHistorySource (data/company-history.csv, a mock 90-day history). Production
 * connects card / bank / accounting platforms through the same interface.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export interface TransactionItem {
  qty: number;
  description: string;
  unitPrice: number;
}

export interface Transaction {
  date: Date;
  merchant: string;
  domain: string;
  category: string;
  amount: number;
  items: TransactionItem[];
  department: string;
  source: string;
}

export interface HistorySource {
  name: string;
  fetchTransactions(since: Date): Promise<Transaction[]>;
}

/** Minimal RFC-4180 line parser (quoted fields, doubled quotes). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") out.push(cur), (cur = "");
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** "2 x Ergonomic office chair @ 179.00; 1 x Toner @ 24.00" */
export function parseItems(s: string): TransactionItem[] {
  return s
    .split(";")
    .map((x) => x.trim().match(/^(\d+(?:\.\d+)?)\s*x\s*(.+?)\s*@\s*(\d+(?:\.\d+)?)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ qty: Number(m[1]), description: m[2], unitPrice: Number(m[3]) }));
}

/**
 * CSV export (date, merchant, domain, category, amount, items, department). The mock file is
 * rebased so its newest transaction is yesterday, keeping the 90-day window current.
 */
export class CsvHistorySource implements HistorySource {
  name = "csv";
  constructor(private file = path.join(process.cwd(), "data", "company-history.csv"), private rebase = true) {}

  async fetchTransactions(since: Date): Promise<Transaction[]> {
    const [header, ...lines] = readFileSync(this.file, "utf8").split(/\r?\n/).filter((l) => l.trim());
    const cols = parseCsvLine(header).map((h) => h.trim().toLowerCase());
    const at = (row: string[], k: string) => row[cols.indexOf(k)] ?? "";
    const rows = lines.map(parseCsvLine).map((r) => ({
      date: new Date(`${at(r, "date")}T12:00:00Z`),
      merchant: at(r, "merchant"),
      domain: at(r, "domain").toLowerCase(),
      category: at(r, "category"),
      amount: Number(at(r, "amount")),
      items: parseItems(at(r, "items")),
      department: at(r, "department"),
      source: `csv:${path.basename(this.file)}`,
    }));
    if (this.rebase && rows.length) {
      const newest = Math.max(...rows.map((r) => r.date.getTime()));
      const shift = Date.now() - 86_400_000 - newest;
      for (const r of rows) r.date = new Date(r.date.getTime() + shift);
    }
    return rows.filter((r) => r.date >= since && r.domain && Number.isFinite(r.amount));
  }
}

class NotConfigured implements HistorySource {
  constructor(public name: string) {}
  async fetchTransactions(): Promise<Transaction[]> {
    throw new Error(`${this.name} history source not configured`);
  }
}

// TODO: Stripe Issuing — GET /v1/issuing/transactions (created[gte]=since), expand merchant_data; map
// merchant_data.name / url / category, amount (cents), purchase_details.receipt for line items.
export class StripeIssuingSource extends NotConfigured {
  constructor() {
    super("stripe-issuing");
  }
}

// TODO: Ramp — GET /developer/v1/transactions (from_date=since), OAuth client credentials; map
// merchant_name, merchant_descriptor, sk_category_name, amount, line_items, user department.
export class RampSource extends NotConfigured {
  constructor() {
    super("ramp");
  }
}

// TODO: Plaid — POST /transactions/sync with an access_token per linked card account; map
// merchant_name, website, personal_finance_category, amount, date (no line items).
export class PlaidSource extends NotConfigured {
  constructor() {
    super("plaid");
  }
}

export function historySource(name = "csv"): HistorySource {
  switch (name) {
    case "csv":
      return new CsvHistorySource();
    case "stripe":
    case "stripe-issuing":
      return new StripeIssuingSource();
    case "ramp":
      return new RampSource();
    case "plaid":
      return new PlaidSource();
    default:
      throw new Error(`unknown history source "${name}" (csv | stripe | ramp | plaid)`);
  }
}
