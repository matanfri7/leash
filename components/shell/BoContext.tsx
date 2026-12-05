"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BE_PRIMARY,
  DEPT_DEFAULT_CHANNEL,
  INITIAL_AGENTS,
  SEED_PURCHASES,
  USER_CONNECTORS,
  type AgentPlatform,
  type ChannelKind,
  type DeptId,
  type FleetAgent,
  type ProtectionHardness,
  type ProtectionSettings,
  type Purchase,
  type UserConnector,
} from "@/lib/demo/fleet";
import { loadBoPersisted, saveBoPersisted } from "@/lib/demo/persist";
import { requestToPurchase, type Feed, type FeedAgent } from "@/lib/demo/live";

/** Backend agent id whose engine requests show on this fleet agent (see BE_PRIMARY). */
export function beAgentFor(fleetId: string): string | undefined {
  return Object.entries(BE_PRIMARY).find(([, f]) => f === fleetId)?.[0];
}

/** Turn the real engine's Enforce mode on/off for a mapped agent (Protect = Enforce). */
function syncEnforce(fleetId: string, on: boolean) {
  const be = beAgentFor(fleetId);
  if (!be) return;
  fetch(`/api/agents/${be}/enforce`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enforce: on }),
  }).catch(() => {});
}

export type AddAgentInput = {
  name: string;
  deptId: DeptId;
  platform: AgentPlatform;
  channel: ChannelKind;
  budget: number;
  dailyCap: number;
  periodDays: number;
  flagThresholdPct: number;
  requireReviewAbove: number;
  hardness: ProtectionHardness;
  protected: boolean;
  status?: FleetAgent["status"];
};

export type UpdateAgentInput = Partial<Omit<AddAgentInput, "deptId">> & {
  deptId?: DeptId;
  name?: string;
};

export type CopilotMode = "docked" | "fullscreen" | "hidden";

export type MapView =
  | { level: "company" }
  | { level: "dept"; deptId: DeptId };

export type BoSelection =
  | { type: "none" }
  | { type: "agent"; id: string; name: string }
  | { type: "dept"; id: DeptId; name: string }
  | { type: "connector"; id: string; name: string }
  | { type: "page"; name: string };

export type ProtectModalState =
  | null
  | { agentId: string; intent: "protect" | "unprotect" }
  | { agentId: string; intent: "settings" };

type BoContextValue = {
  agents: FleetAgent[];
  setAgents: React.Dispatch<React.SetStateAction<FleetAgent[]>>;
  /** Alias for agents; legacy callers */
  fleet: FleetAgent[];
  setFleet: React.Dispatch<React.SetStateAction<FleetAgent[]>>;
  purchases: Purchase[];
  connectors: UserConnector[];
  setConnectors: React.Dispatch<React.SetStateAction<UserConnector[]>>;
  selection: BoSelection;
  select: (s: BoSelection) => void;
  mapView: MapView;
  setMapView: React.Dispatch<React.SetStateAction<MapView>>;
  copilotMode: CopilotMode;
  setCopilotMode: React.Dispatch<React.SetStateAction<CopilotMode>>;
  protectModal: ProtectModalState;
  openProtectModal: (agentId: string, intent: "protect" | "unprotect" | "settings") => void;
  closeProtectModal: () => void;
  confirmProtectChange: (agentId: string, next: boolean) => void;
  updateSettings: (agentId: string, settings: ProtectionSettings) => void;
  updateAgentProtection: (agentId: string, settings: ProtectionSettings, enableProtect: boolean) => void;
  /** Immediate toggle; prefer openProtectModal for UI */
  toggleProtected: (id: string) => void;
  connectModal: UserConnector | null;
  openConnect: (c: UserConnector) => void;
  closeConnect: () => void;
  completeConnect: (id: string) => void;
  manageConnectorId: string | null;
  openManage: (id: string) => void;
  closeManage: () => void;
  connectProtectId: string | null;
  openConnectProtect: (id: string) => void;
  closeConnectProtect: () => void;
  /** Resolve a held demo purchase (Approve / Deny in Needs you) */
  resolvePurchase: (id: string, next: "approved" | "declined") => void;
  /**
   * Resolve held purchases from the live registry.
   * - purchaseId: that row only
   * - all: every currently held row
   * - agentId: that agent's held rows, or all held if none match
   * - (none): first held row
   * Returns the rows that were acted on (sync, from the updater).
   */
  resolveHeld: (
    next: "approved" | "declined",
    filter?: { purchaseId?: string; agentId?: string; all?: boolean },
  ) => Purchase[];
  /** Realistic day spend (not lifetime mandate totals) */
  spendToday: number;
  /** Add a demo agent with full protection fields */
  addAgent: (input: AddAgentInput) => FleetAgent;
  /** Patch name / platform / channel / budgets / protect on an existing agent */
  updateAgent: (id: string, patch: UpdateAgentInput) => void;
  /** Remove agent and their purchases from the live fleet */
  deleteAgent: (id: string) => void;
  /** Always online for champion UI. Mongo errors never surface here. */
  engine: {
    online: true;
    mode: "engine" | "demo";
    agents: FeedAgent[];
    lastError: null;
  };
  /** Reseed demo purchases/spend (used when Reset engine runs without Mongo). */
  resetDemoFleet: () => void;
};

const BoContext = createContext<BoContextValue | null>(null);

/** Merchants must match the agent's spend channel so Live activity reflects fleet reality. */
const MERCHANTS_BY_CHANNEL: Record<ChannelKind, string[]> = {
  "meta-ads": ["meta.com/ads", "facebook.com/business"],
  "instagram-ads": ["instagram.com/ads", "fb.me/boost"],
  "linkedin-ads": ["linkedin.com/campaign"],
  "google-ads": ["ads.google.com"],
  hubspot: ["hubspot.com"],
  greenhouse: ["greenhouse.io"],
  workday: ["workday.com"],
  billcom: ["bill.com", "acme-supplies.biz"],
  concur: ["concur.com", "uber.com"],
  expedia: ["expedia.com", "united.com"],
  aws: ["aws.amazon.com"],
  "notion-saas": ["notion.so", "figma.com"],
};

function merchantFor(channel: ChannelKind) {
  const list = MERCHANTS_BY_CHANNEL[channel] ?? ["vendor.example"];
  return list[Math.floor(Math.random() * list.length)]!;
}

const DEPT_ORDER: DeptId[] = ["marketing", "finance", "hr", "it", "ops"];

export function BoProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [agents, setAgents] = useState<FleetAgent[]>(INITIAL_AGENTS);
  const [purchases, setPurchases] = useState<Purchase[]>(SEED_PURCHASES);
  const [connectors, setConnectors] = useState<UserConnector[]>(USER_CONNECTORS);
  const [selection, setSelection] = useState<BoSelection>({ type: "page", name: "Home" });
  const [mapView, setMapView] = useState<MapView>({ level: "company" });
  const [copilotMode, setCopilotMode] = useState<CopilotMode>("hidden");
  const [connectModal, setConnectModal] = useState<UserConnector | null>(null);
  const [protectModal, setProtectModal] = useState<ProtectModalState>(null);
  const [manageConnectorId, setManageConnectorId] = useState<string | null>(null);
  const [connectProtectId, setConnectProtectId] = useState<string | null>(null);
  /** Mid-morning baseline; ticks slowly so Today stays realistic (~low thousands) */
  const [spendToday, setSpendToday] = useState(1680);
  const deptTickRef = useRef(0);
  const [feed, setFeed] = useState<Feed | null>(null);
  /** Optimistic human decisions on engine rows until the next feed confirms them. */
  const [liveOverride, setLiveOverride] = useState<Record<string, Purchase["status"]>>({});

  // Risk engine feed; /api/feed returns mode:"demo" when Mongo is down (no scary errors)
  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        const json = (await res.json()) as Feed & { error?: string; mode?: Feed["mode"] };
        if (!res.ok) {
          // Treat hard failures as demo so Live activity stays usable offline
          if (!stop) {
            setFeed({ mode: "demo", requests: [], agents: [], serverTime: new Date().toISOString() });
          }
          return;
        }
        if (!stop) {
          setFeed({ ...json, mode: json.mode === "engine" ? "engine" : "demo" });
        }
      } catch {
        if (!stop) {
          setFeed({ mode: "demo", requests: [], agents: [], serverTime: new Date().toISOString() });
        }
      }
    }
    load();
    const t = setInterval(load, 1500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  const livePurchases = useMemo<Purchase[]>(
    () =>
      (feed?.requests ?? []).map((r) => {
        const p = requestToPurchase(r);
        const o = liveOverride[p.id];
        return o && p.status === "held" ? { ...p, status: o } : p;
      }),
    [feed, liveOverride],
  );

  const allPurchases = useMemo(() => [...livePurchases, ...purchases], [livePurchases, purchases]);
  const allPurchasesRef = useRef(allPurchases);
  useEffect(() => {
    allPurchasesRef.current = allPurchases;
  }, [allPurchases]);

  /** Fleet agents with the engine's freeze state applied to mapped agents. */
  const liveAgents = useMemo(() => {
    const frozen = new Set((feed?.agents ?? []).filter((a) => a.status === "frozen").map((a) => a._id));
    if (!frozen.size) return agents;
    return agents.map((a) => {
      const be = beAgentFor(a.id);
      return be && frozen.has(be) ? { ...a, status: "frozen" as const } : a;
    });
  }, [agents, feed]);

  const liveSpend = useMemo(
    () => livePurchases.filter((p) => p.status === "approved").reduce((s, p) => s + p.amount, 0),
    [livePurchases],
  );

  // Hydrate demo store from localStorage once on the client (external store → React state)
  useEffect(() => {
    const saved = loadBoPersisted();
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional one-shot localStorage hydrate
      setAgents(saved.agents);
      setPurchases(saved.purchases);
      setConnectors(saved.connectors);
      setSpendToday(saved.spendToday);
    }
    setHydrated(true);
  }, []);

  // Persist create / edit / delete (and live ticks) while the server session runs
  useEffect(() => {
    if (!hydrated) return;
    saveBoPersisted({ agents, purchases, connectors, spendToday });
  }, [hydrated, agents, purchases, connectors, spendToday]);

  // Dept-paced spend: one department per tick, small dollar adds
  useEffect(() => {
    if (!hydrated) return;
    const t = setInterval(() => {
      const dept = DEPT_ORDER[deptTickRef.current % DEPT_ORDER.length]!;
      deptTickRef.current += 1;

      setAgents((prev) => {
        let dayAdd = 0;
        const next = prev.map((n) => {
          if (!(n.deptId === dept && n.protected && n.status === "active" && n.tickRate > 0)) return n;
          const add = Math.max(0.5, n.tickRate * (0.5 + Math.random() * 0.8));
          dayAdd += add;
          const spent = Math.min(n.budget * 0.98, n.spent + add);
          return { ...n, spent: Math.round(spent * 10) / 10 };
        });
        if (dayAdd > 0) {
          setSpendToday((s) => Math.round((s + dayAdd) * 10) / 10);
        }

        // Sparse purchase events (~18% of ticks)
        const active = next.filter((a) => a.deptId === dept && a.protected && a.status === "active");
        if (active.length && Math.random() > 0.82) {
          const agent = active[Math.floor(Math.random() * active.length)]!;
          const amount = Math.round(12 + Math.random() * 90);
          // Background activity is routine; holds and blocks come from the real engine
          const status: Purchase["status"] = "approved";
          const row: Purchase = {
            id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            agentId: agent.id,
            merchant: merchantFor(agent.channel),
            amount,
            status,
            at: Date.now(),
          };
          setPurchases((p) => [row, ...p].slice(0, 40));
          if (status === "approved") setSpendToday((s) => s + amount);
        }

        return next;
      });
    }, 5200);
    return () => clearInterval(t);
  }, [hydrated]);

  const select = useCallback((s: BoSelection) => setSelection(s), []);

  const openProtectModal = useCallback((agentId: string, intent: "protect" | "unprotect" | "settings") => {
    setProtectModal({ agentId, intent });
  }, []);
  const closeProtectModal = useCallback(() => setProtectModal(null), []);

  const confirmProtectChange = useCallback((agentId: string, next: boolean) => {
    syncEnforce(agentId, next);
    setAgents((prev) => {
      const updated = prev.map((n) =>
        n.id === agentId
          ? { ...n, protected: next, status: next ? ("active" as const) : ("idle" as const) }
          : n,
      );
      const node = updated.find((n) => n.id === agentId);
      if (node) setSelection({ type: "agent", id: agentId, name: node.name });
      return updated;
    });
    setProtectModal(null);
  }, []);

  const updateSettings = useCallback((agentId: string, settings: ProtectionSettings) => {
    setAgents((prev) =>
      prev.map((n) =>
        n.id === agentId ? { ...n, budget: settings.budget || n.budget, settings } : n,
      ),
    );
    setProtectModal(null);
  }, []);

  const updateAgentProtection = useCallback(
    (agentId: string, settings: ProtectionSettings, enableProtect: boolean) => {
      if (enableProtect) syncEnforce(agentId, true);
      setAgents((prev) =>
        prev.map((n) =>
          n.id === agentId
            ? {
                ...n,
                budget: settings.budget || n.budget,
                settings,
                protected: enableProtect ? true : n.protected,
                status: enableProtect ? ("active" as const) : n.status,
              }
            : n,
        ),
      );
      const node = agents.find((a) => a.id === agentId);
      if (node) setSelection({ type: "agent", id: agentId, name: node.name });
      setProtectModal(null);
    },
    [agents],
  );

  const toggleProtected = useCallback((id: string) => {
    const agent = agents.find((a) => a.id === id);
    if (!agent) return;
    openProtectModal(id, agent.protected ? "unprotect" : "protect");
  }, [agents, openProtectModal]);

  const openConnect = useCallback((c: UserConnector) => setConnectModal(c), []);
  const closeConnect = useCallback(() => setConnectModal(null), []);
  const completeConnect = useCallback((id: string) => {
    setConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: "connected", protected: true } : c)),
    );
    setConnectModal(null);
  }, []);

  const openManage = useCallback((id: string) => {
    setManageConnectorId(id);
    setConnectProtectId(null);
  }, []);
  const closeManage = useCallback(() => setManageConnectorId(null), []);
  const openConnectProtect = useCallback((id: string) => {
    setConnectProtectId(id);
    setManageConnectorId(null);
  }, []);
  const closeConnectProtect = useCallback(() => setConnectProtectId(null), []);

  const resolveHeld = useCallback(
    (next: "approved" | "declined", filter?: { purchaseId?: string; agentId?: string; all?: boolean }) => {
      const heldNow = allPurchasesRef.current.filter((p) => p.status === "held");
      let targets: Purchase[] = [];
      if (filter?.purchaseId) {
        targets = heldNow.filter((p) => p.id === filter.purchaseId);
      } else if (filter?.all) {
        targets = heldNow;
      } else if (filter?.agentId) {
        const forAgent = heldNow.filter((p) => p.agentId === filter.agentId);
        // Named agent with nothing held → act on the full live held registry
        targets = forAgent.length ? forAgent : heldNow;
      } else {
        targets = heldNow.slice(0, 1);
      }
      if (!targets.length) return [];

      // Engine rows: a human clears or flags them on the gateway
      const live = targets.filter((p) => p.live);
      if (live.length) {
        setLiveOverride((o) => ({ ...o, ...Object.fromEntries(live.map((p) => [p.id, next])) }));
        for (const p of live) {
          fetch(`/api/requests/${p.id}/decide`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: next === "approved" ? "clear" : "flag" }),
          }).catch(() => {});
        }
      }

      const demo = targets.filter((p) => !p.live);
      if (demo.length) {
        if (next === "approved") {
          const add = demo.reduce((s, p) => s + p.amount, 0);
          if (add) setSpendToday((s) => Math.round((s + add) * 10) / 10);
        }
        const ids = new Set(demo.map((p) => p.id));
        setPurchases((prev) => prev.map((p) => (ids.has(p.id) ? { ...p, status: next } : p)));
      }
      return targets;
    },
    [],
  );

  const resolvePurchase = useCallback(
    (id: string, next: "approved" | "declined") => {
      resolveHeld(next, { purchaseId: id });
    },
    [resolveHeld],
  );

  const addAgent = useCallback((input: AddAgentInput) => {
    const budget = Math.max(0, Math.round(input.budget));
    const dailyCap = Math.max(0, Math.round(input.dailyCap));
    const periodDays = Math.max(1, Math.round(input.periodDays));
    const channel = input.channel || DEPT_DEFAULT_CHANNEL[input.deptId];
    const id = `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const end = new Date();
    end.setDate(end.getDate() + periodDays);
    const enable = !!input.protected;
    const agent: FleetAgent = {
      id,
      name: input.name.trim() || "New agent",
      deptId: input.deptId,
      channel,
      platform: input.platform,
      budget,
      spent: 0,
      protected: enable,
      status: enable ? "active" : input.status ?? "idle",
      x: 45 + Math.random() * 20,
      y: 45 + Math.random() * 20,
      tickRate: 0.5,
      settings: {
        budget,
        dailyCap,
        periodDays,
        endDate: end.toISOString().slice(0, 10),
        flagThresholdPct: Math.min(100, Math.max(1, Math.round(input.flagThresholdPct))),
        requireReviewAbove: Math.max(0, Math.round(input.requireReviewAbove)),
        hardness: input.hardness,
      },
      recentFlags: [],
    };
    setAgents((prev) => [...prev, agent]);
    setSelection({ type: "agent", id: agent.id, name: agent.name });
    setMapView({ level: "dept", deptId: agent.deptId });
    return agent;
  }, []);

  const updateAgent = useCallback((id: string, patch: UpdateAgentInput) => {
    if (patch.protected != null) syncEnforce(id, patch.protected);
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const budget = patch.budget != null ? Math.max(0, Math.round(patch.budget)) : a.budget;
        const settings: ProtectionSettings = {
          ...a.settings,
          budget,
          dailyCap:
            patch.dailyCap != null ? Math.max(0, Math.round(patch.dailyCap)) : a.settings.dailyCap,
          periodDays:
            patch.periodDays != null
              ? Math.max(1, Math.round(patch.periodDays))
              : a.settings.periodDays,
          flagThresholdPct:
            patch.flagThresholdPct != null
              ? Math.min(100, Math.max(1, Math.round(patch.flagThresholdPct)))
              : a.settings.flagThresholdPct,
          requireReviewAbove:
            patch.requireReviewAbove != null
              ? Math.max(0, Math.round(patch.requireReviewAbove))
              : a.settings.requireReviewAbove,
          hardness: patch.hardness ?? a.settings.hardness,
        };
        if (patch.periodDays != null) {
          const end = new Date();
          end.setDate(end.getDate() + settings.periodDays);
          settings.endDate = end.toISOString().slice(0, 10);
        }
        const nextProtected = patch.protected != null ? patch.protected : a.protected;
        return {
          ...a,
          name: patch.name?.trim() || a.name,
          deptId: patch.deptId ?? a.deptId,
          platform: patch.platform ?? a.platform,
          channel: patch.channel ?? a.channel,
          budget,
          protected: nextProtected,
          status:
            patch.status ??
            (patch.protected === true ? "active" : patch.protected === false ? "idle" : a.status),
          settings,
        };
      }),
    );
  }, []);

  const deleteAgent = useCallback((id: string) => {
    setAgents((prev) => prev.filter((a) => a.id !== id));
    setPurchases((prev) => prev.filter((p) => p.agentId !== id));
    setProtectModal((m) => (m?.agentId === id ? null : m));
    setSelection((s) => (s.type === "agent" && s.id === id ? { type: "page", name: "Home" } : s));
  }, []);

  const resetDemoFleet = useCallback(() => {
    setAgents(INITIAL_AGENTS.map((a) => ({ ...a, settings: { ...a.settings }, recentFlags: [...a.recentFlags] })));
    setPurchases(SEED_PURCHASES.map((p) => ({ ...p })));
    setSpendToday(1680);
    setLiveOverride({});
    setFeed({ mode: "demo", requests: [], agents: [], serverTime: new Date().toISOString() });
  }, []);

  const engine = useMemo(
    () => ({
      online: true as const,
      mode: (feed?.mode === "engine" ? "engine" : "demo") as "engine" | "demo",
      agents: feed?.agents ?? [],
      lastError: null,
    }),
    [feed],
  );

  // Keep SSR + first client paint on the seed snapshot so selective hydration
  // cannot race localStorage / feed updates into a mismatch (spendToday Today chip).
  const value = useMemo(
    () => ({
      agents: hydrated ? liveAgents : INITIAL_AGENTS,
      setAgents,
      fleet: hydrated ? liveAgents : INITIAL_AGENTS,
      setFleet: setAgents,
      purchases: hydrated ? allPurchases : SEED_PURCHASES,
      connectors: hydrated ? connectors : USER_CONNECTORS,
      setConnectors,
      selection,
      select,
      mapView,
      setMapView,
      copilotMode,
      setCopilotMode,
      protectModal,
      openProtectModal,
      closeProtectModal,
      confirmProtectChange,
      updateSettings,
      updateAgentProtection,
      toggleProtected,
      connectModal,
      openConnect,
      closeConnect,
      completeConnect,
      manageConnectorId,
      openManage,
      closeManage,
      connectProtectId,
      openConnectProtect,
      closeConnectProtect,
      resolvePurchase,
      resolveHeld,
      spendToday: hydrated ? spendToday + liveSpend : 1680,
      addAgent,
      updateAgent,
      deleteAgent,
      engine,
      resetDemoFleet,
    }),
    [
      hydrated,
      liveAgents,
      allPurchases,
      liveSpend,
      engine,
      resetDemoFleet,
      connectors,
      selection,
      mapView,
      copilotMode,
      protectModal,
      select,
      updateAgentProtection,
      openProtectModal,
      closeProtectModal,
      confirmProtectChange,
      updateSettings,
      toggleProtected,
      connectModal,
      openConnect,
      closeConnect,
      completeConnect,
      manageConnectorId,
      openManage,
      closeManage,
      connectProtectId,
      openConnectProtect,
      closeConnectProtect,
      resolvePurchase,
      resolveHeld,
      spendToday,
      addAgent,
      updateAgent,
      deleteAgent,
    ],
  );

  return <BoContext.Provider value={value}>{children}</BoContext.Provider>;
}

export function useBo() {
  const ctx = useContext(BoContext);
  if (!ctx) throw new Error("useBo must be used within BoProvider");
  return ctx;
}
