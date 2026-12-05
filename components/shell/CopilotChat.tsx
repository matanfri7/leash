"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useBo } from "./BoContext";
import { money } from "@/components/ui";
import { DEPTS, companySpend, deptSpend, type FleetAgent } from "@/lib/demo/fleet";

export type CopilotLink = { label: string; href: string };
export type CopilotResultRow = { label: string; value: string; tone?: "ok" | "warn" | "danger" | "muted" };
export type CopilotPanel = {
  title: string;
  rows: CopilotResultRow[];
  links: CopilotLink[];
};

export type ChatMsg = {
  role: "user" | "assistant";
  text: string;
  provider?: string;
  panel?: CopilotPanel;
};

type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" | "settings" }
  | { type: "protect_all" }
  | { type: "total_spend" }
  | { type: "list_flags" }
  | { type: "list_held" }
  | { type: "approve_held"; purchaseId?: string; agentId?: string; all?: boolean }
  | { type: "deny_held"; purchaseId?: string; agentId?: string; all?: boolean };

const TIMEOUT_MS = 12000;

type CopilotChatValue = {
  msgs: ChatMsg[];
  busy: boolean;
  send: (text: string) => Promise<void>;
};

const CopilotChatContext = createContext<CopilotChatValue | null>(null);

function findAgent(message: string, agents: FleetAgent[]): FleetAgent | undefined {
  const lower = message.toLowerCase();
  const ranked = agents
    .map((a) => ({
      a,
      score:
        (lower.includes(a.name.toLowerCase()) ? 10 : 0) +
        (lower.includes(a.id.toLowerCase()) ? 8 : 0) +
        a.name
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length > 3 && lower.includes(w)).length,
    }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  return ranked[0]?.a;
}

function wantsSpend(lower: string) {
  return (
    lower.includes("total spend") ||
    lower.includes("overall spend") ||
    lower.includes("overall money") ||
    lower.includes("how much") ||
    lower.includes("sum spend") ||
    lower.includes("spend today") ||
    lower.includes("money spent") ||
    lower.includes("what's our spend") ||
    lower.includes("whats our spend") ||
    (lower.includes("money") && (lower.includes("overall") || lower.includes("total") || lower.includes("all"))) ||
    (lower.includes("spend") &&
      (lower.includes("total") ||
        lower.includes("overall") ||
        lower.includes("all") ||
        lower.includes("today") ||
        lower.includes("?"))) ||
    (lower.includes("budget") && (lower.includes("left") || lower.includes("remain") || lower.includes("how")))
  );
}

function wantsFlags(lower: string) {
  return (
    lower.includes("flag") ||
    lower.includes("flagged") ||
    lower.includes("warning") ||
    lower.includes("critical") ||
    (lower.includes("ads") &&
      (lower.includes("warn") || lower.includes("critical") || lower.includes("problem") || lower.includes("issue"))) ||
    lower.includes("what's wrong") ||
    lower.includes("whats wrong")
  );
}

function wantsHeld(lower: string) {
  return (
    lower.includes("needs you") ||
    lower.includes("needs me") ||
    lower.includes("need me") ||
    lower.includes("held") ||
    lower.includes("exception") ||
    lower.includes("pending review") ||
    lower.includes("waiting for")
  );
}

function wantsApproveAll(lower: string) {
  return (
    /\bapprove\s+all\b/.test(lower) ||
    /\bapprove\s+every\b/.test(lower) ||
    lower.includes("approve all the need") ||
    lower.includes("approve the needs") ||
    lower.includes("approve all held") ||
    lower.includes("approve all exceptions")
  );
}

function wantsDenyAll(lower: string) {
  return (
    /\bdeny\s+all\b/.test(lower) ||
    /\breject\s+all\b/.test(lower) ||
    lower.includes("deny all the need") ||
    lower.includes("deny all held")
  );
}

export function CopilotChatProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const {
    selection,
    agents,
    purchases,
    connectors,
    spendToday,
    openProtectModal,
    setMapView,
    select,
    confirmProtectChange,
    resolveHeld,
    setCopilotMode,
  } = useBo();
  const [msgs, setMsgs] = useState<ChatMsg[]>([
    {
      role: "assistant",
      text: "Hi, I'm Leash. Ask about spend, flagged ads, or held exceptions. I can Approve, Deny, or Protect from here.",
      provider: "gemini",
    },
  ]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const spendPanel = useCallback((): CopilotPanel => {
    const company = companySpend(agents);
    const held = purchases.filter((p) => p.status === "held").length;
    const byDept = DEPTS.map((d) => {
      const stats = deptSpend(agents, d.id);
      return {
        label: d.name,
        value: `${money(stats.spent)} / ${money(stats.budget)}`,
        tone: "muted" as const,
      };
    }).filter((r) => !r.value.startsWith("$0 /"));
    return {
      title: "Money (live BO)",
      rows: [
        { label: "Spend today", value: money(Math.round(spendToday)), tone: "ok" },
        { label: "Mandate spent", value: money(company.spent) },
        { label: "Total budget", value: money(company.budget) },
        { label: "Held exceptions", value: String(held), tone: held ? "warn" : "muted" },
        ...byDept,
      ],
      links: [
        { label: "Live activity", href: "/ops" },
        { label: "Budgets", href: "/mandates" },
        { label: "History", href: "/audit" },
      ],
    };
  }, [agents, purchases, spendToday]);

  const flagsPanel = useCallback((): CopilotPanel => {
    const rows: CopilotResultRow[] = [];
    for (const a of agents) {
      for (const f of a.recentFlags.filter((x) => x.severity === "critical" || x.severity === "warn")) {
        rows.push({
          label: `${a.name} · ${f.at}`,
          value: f.label,
          tone: f.severity === "critical" ? "danger" : "warn",
        });
      }
    }
    const declined = purchases.filter((p) => p.status === "declined").slice(0, 5);
    for (const p of declined) {
      const agent = agents.find((a) => a.id === p.agentId);
      rows.push({
        label: agent?.name ?? p.agentId,
        value: `Blocked ${money(p.amount)} @ ${p.merchant}`,
        tone: "danger",
      });
    }
    // Ads-focused first
    const ads = rows.filter((r) => /ads|meta|google|linkedin|instagram|cpc|campaign/i.test(r.label + r.value));
    const rest = rows.filter((r) => !ads.includes(r));
    const ordered = [...ads, ...rest].slice(0, 12);
    return {
      title: "Flags (live BO)",
      rows: ordered.length
        ? ordered
        : [{ label: "Status", value: "No active flags", tone: "muted" }],
      links: [{ label: "Live activity", href: "/ops" }],
    };
  }, [agents, purchases]);

  const heldPanel = useCallback((): CopilotPanel => {
    const held = purchases
      .filter((p) => p.status === "held")
      .map((p) => {
        const agent = agents.find((a) => a.id === p.agentId);
        const critical =
          p.amount >= 500 ||
          /lookalike|\.ru|giftcard/i.test(p.merchant) ||
          !!agent?.recentFlags.some((f) => f.severity === "critical");
        return { p, agent, critical };
      })
      .sort((a, b) => Number(b.critical) - Number(a.critical) || b.p.amount - a.p.amount);
    return {
      title: "Needs you (priority)",
      rows: held.length
        ? held.map(({ p, agent, critical }) => ({
            label: `${critical ? "CRITICAL · " : ""}${agent?.name ?? p.agentId}`,
            value: `${money(p.amount)} @ ${p.merchant}`,
            tone: critical ? ("danger" as const) : ("warn" as const),
          }))
        : [{ label: "Queue", value: "Nothing waiting", tone: "muted" }],
      links: [{ label: "Live activity", href: "/ops" }],
    };
  }, [purchases, agents]);

  const runActions = useCallback(
    (actions: CopilotAction[]): { notes: string[]; panel?: CopilotPanel; links: CopilotLink[] } => {
      const notes: string[] = [];
      const links: CopilotLink[] = [];
      let panel: CopilotPanel | undefined;
      for (const a of actions) {
        if (a.type === "navigate") {
          if (a.href === "/") {
            setMapView({ level: "company" });
            select({ type: "page", name: "Home" });
          }
          router.push(a.href);
          const label =
            a.href === "/mandates"
              ? "Budgets"
              : a.href === "/connectors"
                ? "Connections"
                : a.href === "/ops"
                  ? "Live activity"
                  : a.href === "/audit"
                    ? "History"
                    : a.href === "/"
                      ? "Home"
                      : a.href;
          notes.push(`Opened ${label}.`);
          links.push({ label, href: a.href });
        }
        if (a.type === "total_spend") {
          panel = spendPanel();
          notes.push(
            `Spend today ${panel.rows[0]?.value}. Mandate spent ${panel.rows[1]?.value} of ${panel.rows[2]?.value}.`,
          );
          links.push(...panel.links);
        }
        if (a.type === "list_flags") {
          panel = flagsPanel();
          notes.push(`Showing ${panel.rows.length} flag row(s) from the live BO.`);
          links.push(...panel.links);
        }
        if (a.type === "list_held") {
          panel = heldPanel();
          notes.push(`Needs you queue: ${purchases.filter((p) => p.status === "held").length} held.`);
          links.push(...panel.links);
        }
        if (a.type === "protect_all") {
          const open = agents.filter((x) => !x.protected);
          if (!open.length) notes.push("Every agent is already Protected.");
          else {
            open.forEach((x) => confirmProtectChange(x.id, true));
            notes.push(`Protected ${open.length} agent${open.length === 1 ? "" : "s"}.`);
          }
          links.push({ label: "Budgets", href: "/mandates" }, { label: "Live activity", href: "/ops" });
        }
        if (a.type === "open_protect") {
          const target =
            (a.agentId && agents.find((x) => x.id === a.agentId)) ||
            (selection.type === "agent" ? agents.find((x) => x.id === selection.id) : undefined) ||
            agents.find((x) => (a.intent === "unprotect" ? x.protected : !x.protected));
          if (target) {
            openProtectModal(target.id, a.intent === "settings" ? "settings" : a.intent);
            notes.push(
              `Opened ${a.intent === "unprotect" ? "Unprotect" : a.intent === "settings" ? "Protect settings" : "Protect"} for ${target.name}.`,
            );
            links.push({ label: "Live activity", href: "/ops" }, { label: "Budgets", href: "/mandates" });
          } else notes.push("No matching agent. Name one or pick it on the map.");
        }
        if (a.type === "approve_held" || a.type === "deny_held") {
          const next = a.type === "approve_held" ? ("approved" as const) : ("declined" as const);
          const all = !!a.all;
          const acted = resolveHeld(next, {
            all,
            purchaseId: a.purchaseId,
            agentId: all ? undefined : a.agentId,
          });
          if (acted.length) {
            if (acted.length === 1) {
              const row = acted[0]!;
              const agent = agents.find((x) => x.id === row.agentId);
              notes.push(
                `${next === "approved" ? "Approved" : "Denied"} ${money(row.amount)} for ${agent?.name ?? row.agentId} @ ${row.merchant}.`,
              );
            } else {
              const total = acted.reduce((s, p) => s + p.amount, 0);
              notes.push(
                `${next === "approved" ? "Approved" : "Denied"} ${acted.length} held payments (${money(total)}) from the live Needs you registry.`,
              );
            }
            const remainingIds = new Set(acted.map((p) => p.id));
            const remaining = purchases.filter((p) => p.status === "held" && !remainingIds.has(p.id));
            panel = {
              title: "Needs you (updated)",
              rows: remaining.length
                ? remaining.slice(0, 8).map((p) => {
                    const ag = agents.find((x) => x.id === p.agentId);
                    return {
                      label: ag?.name ?? p.agentId,
                      value: `${money(p.amount)} @ ${p.merchant}`,
                      tone: "warn" as const,
                    };
                  })
                : [{ label: "Held payments", value: "Queue cleared", tone: "ok" }],
              links: [{ label: "Live activity", href: "/ops" }],
            };
          } else {
            const signalN = agents.reduce(
              (n, ag) => n + ag.recentFlags.filter((f) => f.severity === "critical" || f.severity === "warn").length,
              0,
            );
            notes.push(
              signalN
                ? "No held payments in the live registry right now. Needs you may still show Protect warnings; open Protect on those cards."
                : "No held payments in the live registry right now.",
            );
            panel = heldPanel();
          }
          links.push({ label: "Live activity", href: "/ops" });
        }
      }
      return { notes, panel, links };
    },
    [
      agents,
      purchases,
      selection,
      router,
      setMapView,
      select,
      confirmProtectChange,
      openProtectModal,
      resolveHeld,
      spendPanel,
      flagsPanel,
      heldPanel,
    ],
  );

  const extractLocalActions = useCallback(
    (message: string): CopilotAction[] => {
      const lower = message.toLowerCase();
      const actions: CopilotAction[] = [];
      const named = findAgent(message, agents);
      // "approve all the needs…" should not pin a weak agent name match
      const allApprove = wantsApproveAll(lower);
      const allDeny = wantsDenyAll(lower);

      if (wantsSpend(lower)) actions.push({ type: "total_spend" });
      if (wantsFlags(lower)) actions.push({ type: "list_flags" });
      if (wantsHeld(lower) && !lower.includes("approve") && !lower.includes("deny")) {
        actions.push({ type: "list_held" });
      }

      if (
        /\bapprove\b/.test(lower) ||
        lower.includes("approve all held") ||
        lower.includes("approve the held") ||
        allApprove
      ) {
        actions.push({
          type: "approve_held",
          agentId: allApprove ? undefined : named?.id,
          all: allApprove,
        });
      }
      if (/\bdeny\b/.test(lower) || /\breject\b/.test(lower) || lower.includes("deny the held") || allDeny) {
        actions.push({
          type: "deny_held",
          agentId: allDeny ? undefined : named?.id,
          all: allDeny,
        });
      }

      if (lower.includes("protect all") || lower.includes("protect every")) {
        actions.push({ type: "protect_all" });
      } else if (lower.includes("unprotect")) {
        actions.push({ type: "open_protect", agentId: named?.id, intent: "unprotect" });
      } else if (lower.includes("protect settings") || lower.includes("edit protect")) {
        actions.push({ type: "open_protect", agentId: named?.id, intent: "settings" });
      } else if (/\bprotect\b/.test(lower) && !lower.includes("protected")) {
        actions.push({ type: "open_protect", agentId: named?.id, intent: "protect" });
      }

      if (lower.includes("all agents") || lower.includes("budgets")) actions.push({ type: "navigate", href: "/mandates" });
      if (lower.includes("connection")) actions.push({ type: "navigate", href: "/connectors" });
      if (lower.includes("history") || lower.includes("audit")) actions.push({ type: "navigate", href: "/audit" });
      if (
        lower.includes("live activity") ||
        lower.includes("ops") ||
        lower.includes("needs you") ||
        lower.includes("needs me")
      ) {
        actions.push({ type: "navigate", href: "/ops" });
      }
      return actions;
    },
    [agents],
  );

  const boSnapshot = useCallback(() => {
    const company = companySpend(agents);
    const held = purchases.filter((p) => p.status === "held");
    const unprotected = agents.filter((a) => !a.protected).map((a) => a.name);
    const byDept = Object.fromEntries(
      DEPTS.map((d) => {
        const s = deptSpend(agents, d.id);
        return [d.id, { spent: s.spent, budget: s.budget, protected: s.protected, total: s.total }];
      }),
    );
    const flags = agents.flatMap((a) =>
      a.recentFlags
        .filter((f) => f.severity === "critical" || f.severity === "warn")
        .map((f) => ({
          agentId: a.id,
          agentName: a.name,
          dept: a.deptId,
          platform: a.platform,
          severity: f.severity,
          at: f.at,
          label: f.label,
        })),
    );
    return {
      spendToday: Math.round(spendToday),
      totalSpent: company.spent,
      totalBudget: company.budget,
      agentCount: company.total,
      byDept,
      heldExceptions: held.length,
      unprotectedAgents: unprotected,
      connectorsConnected: connectors.filter((c) => c.status === "connected").length,
      flags,
      held: held.map((p) => {
        const agent = agents.find((a) => a.id === p.agentId);
        return {
          id: p.id,
          agentId: p.agentId,
          agentName: agent?.name,
          dept: agent?.deptId,
          merchant: p.merchant,
          amount: p.amount,
          status: p.status,
        };
      }),
      agents: agents.map((n) => ({
        id: n.id,
        name: n.name,
        dept: n.deptId,
        platform: n.platform,
        protected: n.protected,
        spent: Math.round(n.spent),
        budget: n.budget,
        status: n.status,
      })),
      recentPurchases: purchases.slice(0, 15).map((p) => ({
        id: p.id,
        agentId: p.agentId,
        merchant: p.merchant,
        amount: p.amount,
        status: p.status,
      })),
    };
  }, [agents, purchases, connectors, spendToday]);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy) return;
      setCopilotMode((m) => (m === "fullscreen" ? m : "docked"));
      setMsgs((m) => [...m, { role: "user", text: message }]);
      setBusy(true);
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      const lower = message.toLowerCase();

      // Fast local BO answers (no Gemini wait) for money / flags / held / mutations
      const localFirst = extractLocalActions(message);
      const isMutation = localFirst.some(
        (a) =>
          a.type === "approve_held" ||
          a.type === "deny_held" ||
          a.type === "protect_all" ||
          a.type === "open_protect",
      );
      const isBoQuery =
        wantsSpend(lower) ||
        wantsFlags(lower) ||
        wantsHeld(lower) ||
        isMutation;

      if (isBoQuery) {
        const { notes, panel, links } = runActions(localFirst.length ? localFirst : [{ type: "total_spend" }]);
        const finalPanel =
          panel ??
          (links.length
            ? { title: "In-app links", rows: notes.map((n) => ({ label: "Result", value: n })), links }
            : undefined);
        setMsgs((m) => [
          ...m,
          {
            role: "assistant",
            text: notes.join(" ") || "Done.",
            provider: "local",
            panel: finalPanel,
          },
        ]);
        setBusy(false);
        return;
      }

      const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
      try {
        const snapshot = boSnapshot();
        const fleetSummary = snapshot.agents
          .map((n) => `${n.name}: protected=${n.protected} spent=${n.spent}/${n.budget} dept=${n.dept}`)
          .join("; ");
        const res = await fetch("/api/copilot", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            message,
            selection,
            fleetSummary,
            boSnapshot: snapshot,
          }),
          signal: ac.signal,
        });
        const json = (await res.json()) as {
          text?: string;
          provider?: string;
          error?: string;
          actions?: CopilotAction[];
          links?: CopilotLink[];
        };
        const provider = json.provider || "gemini";
        // Prefer BO tool actions for spend/flags/held; leave general Gemini answers alone
        let serverActions = json.actions?.length ? json.actions : extractLocalActions(message);
        if (!serverActions.length || (provider === "demo" && (wantsSpend(lower) || wantsFlags(lower) || wantsHeld(lower)))) {
          const local = extractLocalActions(message);
          if (local.length) serverActions = local;
          else if (wantsFlags(lower)) serverActions = [{ type: "list_flags" }];
          else if (wantsHeld(lower)) serverActions = [{ type: "list_held" }];
          else if (wantsSpend(lower)) serverActions = [{ type: "total_spend" }];
        }
        const { notes, panel, links } = runActions(serverActions);
        const mergedLinks = [...(json.links ?? []), ...links];
        const uniq = mergedLinks.filter(
          (l, i, arr) => arr.findIndex((x) => x.href === l.href && x.label === l.label) === i,
        );
        // DEMO still gets structured BO panels for spend/flags/held only
        let finalPanel: CopilotPanel | undefined =
          panel ??
          (wantsFlags(lower)
            ? flagsPanel()
            : wantsHeld(lower)
              ? heldPanel()
              : wantsSpend(lower)
                ? spendPanel()
                : uniq.length
                  ? {
                      title: "In-app links",
                      rows: notes.map((n) => ({ label: "Result", value: n })),
                      links: uniq,
                    }
                  : undefined);
        if (finalPanel && uniq.length) {
          finalPanel = {
            ...finalPanel,
            links: [...finalPanel.links, ...uniq].filter(
              (l, i, arr) => arr.findIndex((x) => x.href === l.href) === i,
            ),
          };
        }
        const body = [json.text || json.error || "No reply", notes.length ? `\n\n${notes.join(" ")}` : ""]
          .join("")
          .trim()
          .replace(/[—–]/g, ",");
        setMsgs((m) => [
          ...m,
          { role: "assistant", text: body, provider, panel: finalPanel },
        ]);
      } catch (e) {
        const aborted = e instanceof DOMException && e.name === "AbortError";
        let local = extractLocalActions(message);
        if (!local.length) {
          if (wantsFlags(lower)) local = [{ type: "list_flags" }];
          else if (wantsHeld(lower)) local = [{ type: "list_held" }];
          else if (wantsSpend(lower)) local = [{ type: "total_spend" }];
        }
        const { notes, panel, links } = runActions(local);
        const boPanel =
          panel ??
          (wantsFlags(lower)
            ? flagsPanel()
            : wantsHeld(lower)
              ? heldPanel()
              : wantsSpend(lower)
                ? spendPanel()
                : undefined);
        setMsgs((m) => [
          ...m,
          {
            role: "assistant",
            text:
              (aborted
                ? "Timed out."
                : `Gemini unavailable → DEMO. ${(e instanceof Error ? e.message : "Copilot failed").slice(0, 80)}`) +
              (notes.length
                ? `\n\n${notes.join(" ")}`
                : wantsSpend(lower) || wantsFlags(lower) || wantsHeld(lower)
                  ? ""
                  : "\n\nAsk spend, flags, or held for live BO answers while Gemini is down."),
            provider: "demo",
            panel: boPanel
              ? {
                  ...boPanel,
                  links: [...boPanel.links, ...links].filter(
                    (l, i, arr) => arr.findIndex((x) => x.href === l.href) === i,
                  ),
                }
              : links.length
                ? { title: "In-app links", rows: [], links }
                : undefined,
          },
        ]);
      } finally {
        clearTimeout(timer);
        setBusy(false);
      }
    },
    [busy, selection, runActions, setCopilotMode, boSnapshot, extractLocalActions, spendPanel, flagsPanel, heldPanel],
  );

  const value = useMemo(() => ({ msgs, busy, send }), [msgs, busy, send]);
  return <CopilotChatContext.Provider value={value}>{children}</CopilotChatContext.Provider>;
}

export function useCopilotChat() {
  const ctx = useContext(CopilotChatContext);
  if (!ctx) throw new Error("useCopilotChat must be used within CopilotChatProvider");
  return ctx;
}
