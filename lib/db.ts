import { MongoClient, type Db } from "mongodb";
import type {
  Agent,
  Alert,
  Mandate,
  PaymentRequest,
  RegistryMerchant,
  Ticket,
} from "./types";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB || "leash";

const globalForMongo = globalThis as unknown as {
  _leashMongo?: Promise<MongoClient>;
};

function getClient(): Promise<MongoClient> {
  if (!globalForMongo._leashMongo) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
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
    agents: db.collection<Agent>("agents"),
    mandates: db.collection<Mandate>("mandates"),
    requests: db.collection<PaymentRequest>("payment_requests"),
    tickets: db.collection<Ticket>("tickets"),
    alerts: db.collection<Alert>("alerts"),
    merchants: db.collection<RegistryMerchant>("merchant_registry"),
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
