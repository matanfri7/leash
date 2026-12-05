/**
 * Shared plumbing for sponsor integrations. Every integration:
 *   - has a hard timeout,
 *   - has a mock / local fallback,
 *   - reports a failure as an "info" signal that never changes the color.
 */
import { RISK_CONFIG } from "../risk/risk-config";
import type { Layer, Signal } from "../types";

export interface IntegrationResult<T> {
  value: T;
  /** "live": the sponsor API answered. "mock": not configured, or it failed and the fallback ran. */
  mode: "live" | "mock";
  error?: string;
}

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Runs `live` (if configured) with a timeout; on any failure, or when not configured, runs `mock`.
 */
export async function withIntegration<T>(
  name: string,
  opts: {
    configured: boolean;
    live: () => Promise<T>;
    mock: () => Promise<T> | T;
    timeoutMs?: number;
  },
): Promise<IntegrationResult<T>> {
  if (!opts.configured) return { value: await opts.mock(), mode: "mock" };
  try {
    const value = await withTimeout(opts.live(), opts.timeoutMs ?? RISK_CONFIG.integrations.timeoutMs, name);
    return { value, mode: "live" };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.warn(`[${name}] live call failed, using fallback: ${error}`);
    return { value: await opts.mock(), mode: "mock", error };
  }
}

/** Info signal for a failed / degraded enrichment. Never changes the color (0 points, info). */
export function infoSignal(layer: Layer, source: string, message: string): Signal {
  return { layer, code: "ENRICHMENT_DEGRADED", severity: "info", points: 0, message, source };
}

export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? RISK_CONFIG.integrations.timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}
