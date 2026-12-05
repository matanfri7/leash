/**
 * Effective risk config = lib/risk/risk-config.ts defaults + governance overrides stored in
 * MongoDB `settings` {_id: "risk_config"}. Overrides are a flat map of dotted paths → values,
 * written only by an explicitly confirmed policy change (lib/governance/policy.ts).
 */
import type { Collections } from "../db";
import { defaultRiskConfig, type RiskConfig } from "../risk/risk-config";

export type Overrides = Record<string, number | string[]>;

export interface ConfigSettings {
  _id: "risk_config";
  overrides: Overrides;
  appliedAt?: Date;
  appliedBy?: string;
  proposalId?: string;
}

const settings = (c: Collections) => c.db.collection<ConfigSettings>("settings");

export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

export function applyOverrides(base: RiskConfig, overrides: Overrides): RiskConfig {
  const cfg = structuredClone(base);
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let o = cfg as unknown as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
    if (o && keys.at(-1)! in o) o[keys.at(-1)!] = Array.isArray(value) ? [...value] : value;
  }
  return cfg;
}

export async function getOverrides(c: Collections): Promise<ConfigSettings> {
  return (await settings(c).findOne({ _id: "risk_config" })) ?? { _id: "risk_config", overrides: {} };
}

export async function getEffectiveConfig(c: Collections): Promise<RiskConfig> {
  const s = await getOverrides(c);
  return applyOverrides(defaultRiskConfig(), s.overrides);
}

export async function saveOverrides(c: Collections, overrides: Overrides, meta: { by: string; proposalId?: string }) {
  await settings(c).replaceOne(
    { _id: "risk_config" },
    { overrides, appliedAt: new Date(), appliedBy: meta.by, proposalId: meta.proposalId },
    { upsert: true },
  );
}
