/**
 * Archil disk (https://docs.archil.com/sdks/typescript) — forensic audit trail storage.
 *   SDK: npm "disk" → archil.configure({ apiKey, region }); getDisk(id); putObject / getObject
 *   Env: ARCHIL_API_KEY, ARCHIL_REGION (default aws-us-east-1), ARCHIL_DISK_ID (dsk-…)
 *   Or:  ARCHIL_MOUNT_PATH — an Archil disk mounted with `archil mount` (plain file writes).
 * Not configured or failing → local folder ./audit-trail (same layout), clearly labeled "local".
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { withIntegration } from "./_base";

// Serverless deploys (Vercel) have a read-only filesystem except /tmp.
const LOCAL_ROOT = process.env.VERCEL ? "/tmp/audit-trail" : path.join(process.cwd(), "audit-trail");

export type EvidenceStore = "archil" | "archil-mount" | "local";

function mode(): EvidenceStore {
  if (process.env.ARCHIL_MOUNT_PATH?.trim()) return "archil-mount";
  if (process.env.ARCHIL_API_KEY?.trim() && process.env.ARCHIL_DISK_ID?.trim()) return "archil";
  return "local";
}

type Disk = {
  putObject(key: string, body: string | Uint8Array, contentType?: string): Promise<unknown>;
  getObject(key: string): Promise<Uint8Array>;
};
const g = globalThis as unknown as { _leashArchilDisk?: Promise<Disk> };

async function disk(): Promise<Disk> {
  if (!g._leashArchilDisk) {
    g._leashArchilDisk = (async () => {
      const archil = (await import("disk")) as unknown as {
        configure(o: { apiKey?: string; region?: string }): void;
        getDisk(id: string): Promise<Disk>;
      };
      archil.configure({ apiKey: process.env.ARCHIL_API_KEY, region: process.env.ARCHIL_REGION || "aws-us-east-1" });
      return archil.getDisk(process.env.ARCHIL_DISK_ID!.trim());
    })().catch((e) => {
      g._leashArchilDisk = undefined;
      throw e;
    });
  }
  return g._leashArchilDisk;
}

function safeKey(key: string) {
  const k = path.posix.normalize(key).replace(/^\/+/, "");
  if (k.startsWith("..")) throw new Error("bad key");
  return k;
}

async function localWrite(root: string, key: string, body: string) {
  const file = path.join(root, safeKey(key));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

/** Write a set of files; returns where they went ("archil" / "archil-mount" / "local"). */
export async function putFiles(files: { key: string; body: string; contentType: string }[]): Promise<{ store: EvidenceStore; error?: string }> {
  const m = mode();
  if (m === "archil-mount") {
    const root = process.env.ARCHIL_MOUNT_PATH!.trim();
    try {
      for (const f of files) await localWrite(root, f.key, f.body);
      return { store: "archil-mount" };
    } catch (e) {
      for (const f of files) await localWrite(LOCAL_ROOT, f.key, f.body);
      return { store: "local", error: e instanceof Error ? e.message : String(e) };
    }
  }
  const res = await withIntegration("archil", {
    configured: m === "archil",
    timeoutMs: 15000,
    live: async () => {
      const d = await disk();
      for (const f of files) await d.putObject(safeKey(f.key), f.body, f.contentType);
      return "archil" as EvidenceStore;
    },
    mock: async () => {
      for (const f of files) await localWrite(LOCAL_ROOT, f.key, f.body);
      return "local" as EvidenceStore;
    },
  });
  return { store: res.value, error: res.error };
}

export async function getFile(store: EvidenceStore, key: string): Promise<string> {
  if (store === "archil") return new TextDecoder().decode(await (await disk()).getObject(safeKey(key)));
  const root = store === "archil-mount" ? process.env.ARCHIL_MOUNT_PATH!.trim() : LOCAL_ROOT;
  return readFile(path.join(root, safeKey(key)), "utf8");
}

export function storeLabel(store: EvidenceStore, key: string) {
  if (store === "archil") return `archil://${process.env.ARCHIL_DISK_ID}/${key}`;
  if (store === "archil-mount") return `archil-mount://${key}`;
  return `local://audit-trail/${key}`;
}
