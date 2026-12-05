#!/usr/bin/env node
// Launches MongoDB's MCP server (mongodb-mcp-server) against the same database
// the app uses, reading credentials from .env.local so no secret lives in an
// MCP config file. Registered with: claude mcp add mongodb -- node scripts/mongo-mcp.mjs
//
// stdout is the MCP protocol channel: never print to it here.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
config({ path: path.join(root, ".env.local"), quiet: true });
config({ path: path.join(root, ".env"), quiet: true });

// Same resolution order as lib/db.ts.
function resolveUri() {
  const full = process.env.MONGODB_URI?.trim();
  if (full) return full;
  const user = process.env.MONGODB_USER?.trim();
  const password = process.env.MONGODB_PASSWORD?.trim();
  const host = process.env.MONGODB_HOST?.trim();
  if (user && password && host) {
    return `mongodb+srv://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/?retryWrites=true&w=majority&appName=leash-mcp`;
  }
  return "mongodb://127.0.0.1:27017";
}

const child = spawn("npx", ["-y", "mongodb-mcp-server@3"], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    MDB_MCP_CONNECTION_STRING: resolveUri(),
    MDB_MCP_TELEMETRY: "disabled",
  },
});
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
