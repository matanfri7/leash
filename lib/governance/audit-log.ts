/**
 * Tamper-evident audit log (governance, F29).
 * Every event stores hash = sha256(prevHash + canonical(event)); the first event chains from
 * GENESIS. Editing, deleting or reordering any event breaks every hash after it, which
 * verifyAuditLog() reports with the first broken sequence number.
 */
import { createHash } from "node:crypto";
import type { Collections } from "../db";

export const GENESIS = "0".repeat(64);

export interface AuditEvent {
  _id: number; // sequence number, 1-based
  type: string;
  actor: string;
  at: Date;
  data: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

/** Stable JSON: sorted keys, Dates as ISO strings. */
export function canonical(v: unknown): string {
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export function eventHash(prevHash: string, e: Pick<AuditEvent, "_id" | "type" | "actor" | "at" | "data">): string {
  return createHash("sha256")
    .update(prevHash + canonical({ seq: e._id, type: e.type, actor: e.actor, at: e.at, data: e.data }))
    .digest("hex");
}

const col = (c: Collections) => c.db.collection<AuditEvent>("audit_log");

// Appends are serialized in-process so each event chains from the one before it.
const g = globalThis as unknown as { _leashAuditQueue?: Promise<unknown> };

export function appendAudit(c: Collections, e: { type: string; actor: string; data: Record<string, unknown> }): Promise<AuditEvent> {
  const run = async (): Promise<AuditEvent> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const last = await col(c).find({}).sort({ _id: -1 }).limit(1).next();
      const ev: Omit<AuditEvent, "hash"> = {
        _id: (last?._id ?? 0) + 1,
        type: e.type,
        actor: e.actor,
        at: new Date(),
        data: JSON.parse(JSON.stringify(e.data ?? {})), // plain JSON, so it round-trips exactly
        prevHash: last?.hash ?? GENESIS,
      };
      const full: AuditEvent = { ...ev, hash: eventHash(ev.prevHash, ev) };
      try {
        await col(c).insertOne(full);
        return full;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err; // seq taken by another process: retry
      }
    }
    throw new Error("audit log append failed after retries");
  };
  const p = (g._leashAuditQueue ?? Promise.resolve()).then(run, run);
  g._leashAuditQueue = p.catch(() => {});
  return p;
}

export interface VerifyResult {
  ok: boolean;
  events: number;
  head?: string;
  brokenAt?: number;
  problem?: string;
}

export async function verifyAuditLog(c: Collections): Promise<VerifyResult> {
  let prev = GENESIS;
  let expectSeq = 1;
  let n = 0;
  for await (const e of col(c).find({}).sort({ _id: 1 })) {
    n++;
    if (e._id !== expectSeq) return { ok: false, events: n, brokenAt: expectSeq, problem: `event #${expectSeq} is missing (next is #${e._id})` };
    if (e.prevHash !== prev) return { ok: false, events: n, brokenAt: e._id, problem: `event #${e._id} does not chain from #${e._id - 1}` };
    const h = eventHash(prev, e);
    if (h !== e.hash) return { ok: false, events: n, brokenAt: e._id, problem: `event #${e._id} (${e.type}) was modified after it was written` };
    prev = e.hash;
    expectSeq++;
  }
  return { ok: true, events: n, head: prev };
}
