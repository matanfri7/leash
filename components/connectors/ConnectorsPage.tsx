"use client";

import { useBo } from "@/components/shell/BoContext";
import type { UserConnector } from "@/lib/demo/fleet";

const KIND_LABEL: Record<UserConnector["kind"], string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  email: "Email",
  slack: "Slack",
  erp: "ERP",
  custom: "Custom",
};

export default function ConnectorsPage() {
  const { connectors, setConnectors, select } = useBo();

  function toggleHarness(id: string) {
    setConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, harnessed: !c.harnessed } : c)),
    );
  }

  function cycleStatus(id: string) {
    setConnectors((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next =
          c.status === "off" ? "pending" : c.status === "pending" ? "connected" : "off";
        return { ...c, status: next };
      }),
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Connectors</h1>
        <p className="mt-1 text-sm text-slate-500">
          Hook up your firm&apos;s tools. Leash wraps spend paths — chat stays yours.
        </p>
      </header>

      <div className="space-y-3">
        {connectors.map((c) => (
          <article
            key={c.id}
            role="button"
            tabIndex={0}
            onClick={() => select({ type: "connector", id: c.id, name: c.name })}
            onKeyDown={(e) => {
              if (e.key === "Enter") select({ type: "connector", id: c.id, name: c.name });
            }}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--leash-border)] bg-[var(--leash-panel)] px-4 py-3 hover:border-slate-600"
          >
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-[#0A0D12] text-xs font-bold text-slate-300 ring-1 ring-[var(--leash-border)]">
              {KIND_LABEL[c.kind].slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-100">{c.name}</div>
              <div className="text-xs text-slate-500">{c.note}</div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cycleStatus(c.id);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-bold uppercase ${
                c.status === "connected"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : c.status === "pending"
                    ? "bg-amber-500/15 text-amber-300"
                    : "bg-slate-800 text-slate-400"
              }`}
            >
              {c.status}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleHarness(c.id);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                c.harnessed ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-800 text-slate-400"
              }`}
            >
              {c.harnessed ? "Harnessed" : "Not harnessed"}
            </button>
          </article>
        ))}
      </div>

      <button
        type="button"
        className="rounded-xl border border-dashed border-[var(--leash-border)] px-4 py-6 text-sm text-slate-500 hover:border-slate-600 hover:text-slate-300"
        onClick={() =>
          setConnectors((prev) => [
            ...prev,
            {
              id: `custom-${prev.length + 1}`,
              name: "Custom MCP",
              kind: "custom",
              status: "pending",
              harnessed: false,
              note: "Paste server URL in production",
            },
          ])
        }
      >
        + Add connector
      </button>
    </div>
  );
}
