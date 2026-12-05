"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { money } from "@/components/ui";
import { PLATFORM_LABEL, type FleetAgent } from "@/lib/demo/fleet";

type Size = "lane" | "list";

type Props = {
  agent: FleetAgent;
  size?: Size;
  selected?: boolean;
  className?: string;
  style?: CSSProperties;
  onSelect?: () => void;
  onProtect?: () => void;
};

/**
 * Marketing-lane agent card: channel icon, name, AI, spent/budget bar,
 * Protected/Unprotected + Detail. Used on Home lanes, Live activity, Budgets, etc.
 */
export default function FleetAgentCard({
  agent,
  size = "list",
  selected,
  className = "",
  style,
  onSelect,
  onProtect,
}: Props) {
  const pct = agent.budget ? Math.min(100, Math.round((agent.spent / agent.budget) * 100)) : 0;
  const lane = size === "lane";
  const icon = lane ? 20 : 28;
  const aiIcon = lane ? 10 : 12;

  return (
    <div
      className={`agent-drift shrink-0 rounded-[10px] bg-white shadow-sm ring-1 transition-shadow ${
        selected ? "ring-2 ring-[var(--leash-blue)]" : "ring-[var(--leash-border)]"
      } ${lane ? "px-2 py-1.5" : "p-2.5"} ${className}`}
      style={style}
    >
      <button
        type="button"
        className={`flex w-full flex-col text-left ${lane ? "gap-1" : "gap-1.5"}`}
        onClick={onSelect}
      >
        <div className={`flex w-full items-center ${lane ? "gap-1.5" : "gap-2"}`}>
          <ChannelLogo kind={agent.channel} size={icon} />
          <div className="min-w-0 flex-1">
            <div
              className={`truncate font-semibold leading-tight text-[var(--leash-navy)] ${
                lane ? "text-[11px]" : "text-[13px]"
              }`}
            >
              {agent.name}
            </div>
            <div className={`flex items-center gap-1 text-[var(--leash-muted)] ${lane ? "text-[9px]" : "text-[10px]"}`}>
              <ServiceLogo kind={agent.platform} size={aiIcon} />
              {PLATFORM_LABEL[agent.platform]}
            </div>
          </div>
        </div>
        <div
          className={`w-full font-mono leading-tight text-[var(--leash-navy)] ${
            lane ? "text-[10px]" : "text-[11px]"
          }`}
        >
          <span className="tick-pulse inline-block">{money(Math.round(agent.spent))}</span>
          <span className="text-[var(--leash-muted)]"> / {money(agent.budget)}</span>
        </div>
        <div className={`w-full overflow-hidden rounded-full bg-[var(--leash-border)]/50 ${lane ? "h-1" : "h-1.5"}`}>
          <div
            className="h-full rounded-full bg-[var(--leash-blue)] transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </button>
      <div className={`flex gap-1 ${lane ? "mt-1" : "mt-2"}`}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onProtect?.();
          }}
          className={`flex-1 font-bold ${
            lane ? "rounded-[7px] px-1.5 py-1 text-[9px]" : "rounded-[8px] px-2 py-1.5 text-[10px]"
          } ${
            agent.protected
              ? "bg-[var(--leash-blue)] text-white"
              : "bg-white text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]"
          }`}
        >
          {agent.protected ? "Protected" : "Unprotected"}
        </button>
        <Link
          href={`/agents/${agent.id}`}
          className={`bg-[var(--leash-navy)] font-semibold text-white ${
            lane ? "rounded-[7px] px-2 py-1 text-[9px]" : "rounded-[8px] px-2.5 py-1.5 text-[10px]"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          Detail
        </Link>
      </div>
    </div>
  );
}
