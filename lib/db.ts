import { MongoClient, type Db } from "mongodb";
import type {
  Agent,
  Alert,
  FraudIncident,
  Mandate,
  PaymentRequest,
  RegistryMerchant,
  Ticket,
} from "./types";

// Either a full MONGODB_URI, or the Atlas pieces (user / password / host),
// or nothing for a local MongoDB (`npm run db:local`).
function resolveUri(): string {
  const full = process.env.MONGODB_URI?.trim();
  if (full) return full;
  const user = process.env.MONGODB_USER?.trim();
  const password = process.env.MONGODB_PASSWORD?.trim();
  const host = process.env.MONGODB_HOST?.trim();
  if (user && password && host) {
    return `mongodb+srv://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/?retryWrites=true&w=majority&appName=leash`;
  }
  return "mongodb://127.0.0.1:27017";
}

const uri = resolveUri();
const dbName = process.env.MONGODB_DB || "leash";

const globalForMongo = globalThis as unknown as {
  _leashMongo?: Promise<MongoClient>;
};

function getClient(): Promise<MongoClient> {
  if (!globalForMongo._leashMongo) {
    // Atlas needs a longer window than local; keep local/demo fail-fast.
    const atlas = uri.startsWith("mongodb+srv://");
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: atlas ? 10000 : 1500,
    });
    globalForMongo._leashMongo = client.connect().catch((err) => {
      globalForMongo._leashMongo = undefined;
      throw err;
    });
  }
  return globalForMongo._leashMongo;
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(dbName);
}

export async function cols() {
  const db = await getDb();
  return {
    db,
    agents: db.collection<Agent>("agents"),
    mandates: db.collection<Mandate>("mandates"),
    requests: db.collection<PaymentRequest>("payment_requests"),
    tickets: db.collection<Ticket>("tickets"),
    alerts: db.collection<Alert>("alerts"),
    merchants: db.collection<RegistryMerchant>("merchant_registry"),
    incidents: db.collection<FraudIncident>("fraud_incidents"),
  };
}

export type Collections = Awaited<ReturnType<typeof cols>>;

export async function closeDb() {
  if (globalForMongo._leashMongo) {
    const c = await globalForMongo._leashMongo;
    await c.close();
    globalForMongo._leashMongo = undefined;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}
