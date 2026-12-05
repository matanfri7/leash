/**
 * Local MongoDB for development without Atlas. Persists to ./.mongo-data.
 * Usage: npm run db:local   (then MONGODB_URI=mongodb://127.0.0.1:27017)
 */
import { mkdirSync } from "node:fs";
import { MongoMemoryServer } from "mongodb-memory-server";

async function main() {
  const dbPath = ".mongo-data";
  mkdirSync(dbPath, { recursive: true });
  const port = Number(process.env.LOCAL_MONGO_PORT || 27017);
  const server = await MongoMemoryServer.create({
    instance: { port, dbPath, storageEngine: "wiredTiger", ip: "127.0.0.1" },
  });
  console.log(`Local MongoDB running at ${server.getUri()} (data in ${dbPath}). Ctrl+C to stop.`);
  const stop = async () => {
    await server.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
