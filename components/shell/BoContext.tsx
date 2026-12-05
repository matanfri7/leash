"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  INITIAL_AGENTS,
  SEED_PURCHASES,
  USER_CONNECTORS,
  type DeptId,
  type FleetAgent,
  type ProtectionSettings,
  type Purchase,
  type UserConnector,
} from "@/lib/demo/fleet";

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
};

const BoContext = createContext<BoContextValue | null>(null);

const MERCHANTS = [
  "meta.com/ads",
  "linkedin.com/campaign",
  "ads.google.com",
  "aws.amazon.com",
  "bill.com",
  "expedia.com",
  "greenhouse.io",
  "hubspot.com",
];

export function BoProvider({ children }: { children: ReactNode }) {
  const [agents, setAgents] = useState<FleetAgent[]>(INITIAL_AGENTS);
  const [purchases, setPurchases] = useState<Purchase[]>(SEED_PURCHASES);
  const [connectors, setConnectors] = useState<UserConnector[]>(USER_CONNECTORS);
  const [selection, setSelection] = useState<BoSelection>({ type: "page", name: "Home" });
  const [mapView, setMapView] = useState<MapView>({ level: "company" });
  const [copilotMode, setCopilotMode] = useState<CopilotMode>("docked");
  const [connectModal, setConnectModal] = useState<UserConnector | null>(null);
  const [protectModal, setProtectModal] = useState<ProtectModalState>(null);
  const [manageConnectorId, setManageConnectorId] = useState<string | null>(null);
  const [connectProtectId, setConnectProtectId] = useState<string | null>(null);

  // Live spend + purchase registry + light agent drift
  useEffect(() => {
    const t = setInterval(() => {
      setAgents((prev) => {
        const next = prev.map((n) => {
          if (!(n.protected && n.status === "active" && n.tickRate > 0)) return n;
          const add = n.tickRate * (0.35 + Math.random());
          const spent = Math.min(n.budget * 0.98, n.spent + add);
          return { ...n, spent: Math.round(spent) };
        });

        const active = next.filter((a) => a.protected && a.status === "active");
        if (active.length && Math.random() > 0.45) {
          const agent = active[Math.floor(Math.random() * active.length)]!;
          const amount = Math.round(40 + Math.random() * 480);
          const roll = Math.random();
          const status: Purchase["status"] =
            roll > 0.97 ? "declined" : roll > 0.9 ? "held" : "approved";
          const row: Purchase = {
            id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            agentId: agent.id,
            merchant: MERCHANTS[Math.floor(Math.random() * MERCHANTS.length)]!,
            amount,
            status,
            at: Date.now(),
          };
          setPurchases((p) => [row, ...p].slice(0, 40));
        }

        return next;
      });
    }, 2400);
    return () => clearInterval(t);
  }, []);

  const select = useCallback((s: BoSelection) => setSelection(s), []);

  const openProtectModal = useCallback((agentId: string, intent: "protect" | "unprotect" | "settings") => {
    setProtectModal({ agentId, intent });
  }, []);
  const closeProtectModal = useCallback(() => setProtectModal(null), []);

  const confirmProtectChange = useCallback((agentId: string, next: boolean) => {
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

  const resolvePurchase = useCallback((id: string, next: "approved" | "declined") => {
    setPurchases((prev) => prev.map((p) => (p.id === id ? { ...p, status: next } : p)));
  }, []);

  const value = useMemo(
    () => ({
      agents,
      setAgents,
      fleet: agents,
      setFleet: setAgents,
      purchases,
      connectors,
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
    }),
    [
      agents,
      purchases,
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
    ],
  );

  return <BoContext.Provider value={value}>{children}</BoContext.Provider>;
}

export function useBo() {
  const ctx = useContext(BoContext);
  if (!ctx) throw new Error("useBo must be used within BoProvider");
  return ctx;
}
