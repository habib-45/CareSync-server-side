/**
 * Starts a local, persistent MongoDB instance using the real mongod binary
 * managed by mongodb-memory-server. Data is stored in `.data/db` between runs.
 * Production deployments should set MONGODB_URI to a MongoDB Atlas cluster.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dbPath = path.join(root, ".data", "db");
fs.mkdirSync(dbPath, { recursive: true });

const port = Number(process.env.LOCAL_MONGO_PORT || 27017);

const mongod = await MongoMemoryServer.create({
  instance: {
    port,
    dbPath,
    storageEngine: "wiredTiger",
    ip: "127.0.0.1",
  },
});

console.log(`[db-local] MongoDB listening at ${mongod.getUri()}`);
console.log(`[db-local] Persisted data directory: ${dbPath}`);
console.log("[db-local] Keep this terminal open while developing. Press Ctrl+C to stop.");

const shutdown = async () => {
  await mongod.stop({ doCleanup: false, force: false });
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
