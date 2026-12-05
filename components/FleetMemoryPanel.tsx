"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FraudIncident } from "@/lib/types";
import { timeOf } from "./ui";

/** Dashboard panel: what the fleet has learned from red incidents (Cognee fleet memory). */
export function FleetMemoryPanel({ tick }: { tick: number }) {
  const [data, setData] = useState<{ cognee: string; incidents: FraudIncident[] } | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/fleet-memory", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !stop && !j.error && setData(j))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [tick]);

  return (
    <div>
      <h2 className="mb-3 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
        Fleet memory
        <span className="rounded bg-violet-500/15 px-1.5 text-[10px] normal-case tracking-normal text-violet-300 ring-1 ring-violet-500/30">
          Cognee · {data?.cognee ?? "…"}
        </span>
      </h2>
      <div className="space-y-2">
        {!data?.incidents.length && (
          <p className="rounded-xl border border-dashed border-slate-800 p-3 text-center text-xs text-slate-500">
            No incidents remembered yet. Every red request is remembered for the whole fleet.
          </p>
        )}
        {data?.incidents.map((inc) => (
          <div key={inc._id} className="rounded-lg border border-violet-800/50 bg-violet-950/20 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-violet-200">{inc.domain}</span>
              {inc.brand && <span className="text-slate-400">imitates “{inc.brand}”</span>}
              <span className="ml-auto font-mono text-slate-500">{timeOf(inc.at)}</span>
            </div>
            <div className="mt-0.5 text-slate-400">
              Seen by{" "}
              <Link href={`/requests/${inc.requestId}`} className="text-slate-200 underline">
                {inc.agentName}
              </Link>{" "}
              · {inc.signals.slice(0, 4).join(", ")}
            </div>
            {inc.injectedTexts[0] && <p className="mt-1 line-clamp-2 italic text-red-200/80">“{inc.injectedTexts[0]}”</p>}
            {!!inc.protected?.length && (
              <div className="mt-1 font-semibold text-emerald-300">
                🛡 Protected {inc.protected.length} later request{inc.protected.length === 1 ? "" : "s"}:{" "}
                {inc.protected.map((p) => (
                  <Link key={p.requestId} href={`/requests/${p.requestId}`} className="mr-1 underline">
                    {p.agentId}
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-0.5 text-[10px] text-slate-500">{inc.cognee === "synced" ? "synced to Cognee" : "MongoDB mirror"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
