import { connection } from "next/server";
import type { ChangeStream } from "mongodb";
import { getDb } from "@/lib/db";

/** Collections whose changes the dashboard cares about. */
const WATCHED = ["payment_requests", "alerts", "agents", "fraud_incidents", "mandates", "audit_log"];

/**
 * Server-Sent Events fed by a MongoDB Change Stream (Atlas replica set).
 * Each change → `event: change` with { coll, op, id }. The dashboard refetches on events and
 * falls back to polling if the stream is unavailable (e.g. a standalone local mongod).
 */
export async function GET(req: Request) {
  await connection();
  const encoder = new TextEncoder();
  let stream: ChangeStream | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* closed */
        }
      };
      const close = () => {
        if (heartbeat) clearInterval(heartbeat);
        stream?.close().catch(() => {});
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", close);

      try {
        const db = await getDb();
        stream = db.watch([{ $match: { "ns.coll": { $in: WATCHED } } }], { fullDocument: "default" });
        stream.on("change", (ch) => {
          const c = ch as { ns?: { coll?: string }; operationType: string; documentKey?: { _id?: unknown }; fullDocument?: { risk?: { color?: string } } };
          send("change", {
            coll: c.ns?.coll,
            op: c.operationType,
            id: c.documentKey?._id,
            color: c.fullDocument?.risk?.color,
          });
        });
        stream.on("error", (e) => {
          send("unsupported", { reason: e instanceof Error ? e.message : String(e) });
          close();
        });
        send("ready", { watching: WATCHED, via: "MongoDB change stream" });
        heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
          } catch {
            close();
          }
        }, 15000);
      } catch (e) {
        send("unsupported", { reason: e instanceof Error ? e.message : String(e) });
        close();
      }
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat);
      stream?.close().catch(() => {});
    },
  });

  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
