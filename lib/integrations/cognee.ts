/**
 * Cognee Cloud (https://docs.cognee.ai/cognee-cloud/http-api) — fleet memory of fraud incidents.
 *
 *   remember  POST {COGNEE_BASE_URL}/api/v1/remember   multipart: raw_data, datasetName, run_in_background
 *   recall    POST {COGNEE_BASE_URL}/api/v1/recall     JSON: { query, datasets, search_type, top_k, only_context }
 *   auth      X-Api-Key (+ X-Tenant-Id when given)
 *
 * Env: COGNEE_API_KEY, COGNEE_BASE_URL (tenant host, e.g. https://tenant-<id>.aws.cognee.ai),
 *      COGNEE_TENANT_ID (optional), COGNEE_DATASET (default leash_fleet_memory).
 * Not configured or failing → the caller falls back to the MongoDB mirror (lib/fleet-memory.ts).
 */
import { withIntegration, type IntegrationResult } from "./_base";

const DATASET = () => process.env.COGNEE_DATASET || "leash_fleet_memory";

export function cogneeConfigured(): boolean {
  return !!(process.env.COGNEE_API_KEY?.trim() && process.env.COGNEE_BASE_URL?.trim());
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { "X-Api-Key": process.env.COGNEE_API_KEY!.trim() };
  if (process.env.COGNEE_TENANT_ID?.trim()) h["X-Tenant-Id"] = process.env.COGNEE_TENANT_ID.trim();
  return h;
}

const base = () => process.env.COGNEE_BASE_URL!.trim().replace(/\/+$/, "");

async function post(path: string, body: BodyInit, extra: Record<string, string> = {}) {
  const res = await fetch(`${base()}/api/v1${path}`, { method: "POST", headers: { ...headers(), ...extra }, body });
  const text = await res.text();
  if (!res.ok) throw new Error(`Cognee ${path} HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text ? (JSON.parse(text) as unknown) : null;
}

/** Store one incident's text in the fleet-memory dataset (processed in the background on Cognee). */
export async function cogneeRemember(text: string): Promise<IntegrationResult<boolean>> {
  return withIntegration("cognee.remember", {
    configured: cogneeConfigured(),
    timeoutMs: 8000,
    live: async () => {
      const form = new FormData();
      form.append("raw_data", text);
      form.append("datasetName", DATASET());
      form.append("run_in_background", "true");
      await post("/remember", form);
      return true;
    },
    mock: () => false, // the MongoDB mirror is written by the caller in every mode
  });
}

/** Incident ids ("INCIDENT inc_…") found in Cognee's recall results for this query. */
export async function cogneeRecall(query: string): Promise<IntegrationResult<string[] | null>> {
  return withIntegration("cognee.recall", {
    configured: cogneeConfigured(),
    live: async () => {
      const res = await post(
        "/recall",
        JSON.stringify({ query, datasets: [DATASET()], search_type: "CHUNKS", top_k: 10, only_context: true }),
        { "content-type": "application/json" },
      );
      const ids = new Set<string>();
      for (const m of JSON.stringify(res ?? "").matchAll(/INCIDENT (inc_[a-z0-9]+)/g)) ids.add(m[1]);
      return [...ids];
    },
    mock: () => null, // null = "use the mirror's own matching"
  });
}
