"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { INITIAL_FLEET, USER_CONNECTORS, type FleetNode, type UserConnector } from "@/lib/demo/fleet";

export type CopilotMode = "docked" | "fullscreen" | "hidden";

export type BoSelection =
  | { type: "none" }
  | { type: "agent"; id: string; name: string }
  | { type: "connector"; id: string; name: string }
  | { type: "page"; name: string };

type BoContextValue = {
  fleet: FleetNode[];
  setFleet: React.Dispatch<React.SetStateAction<FleetNode[]>>;
  connectors: UserConnector[];
  setConnectors: React.Dispatch<React.SetStateAction<UserConnector[]>>;
  selection: BoSelection;
  select: (s: BoSelection) => void;
  copilotMode: CopilotMode;
  setCopilotMode: React.Dispatch<React.SetStateAction<CopilotMode>>;
  toggleProtected: (id: string) => void;
  connectModal: UserConnector | null;
  openConnect: (c: UserConnector) => void;
  closeConnect: () => void;
  completeConnect: (id: string) => void;
};

const BoContext = createContext<BoContextValue | null>(null);

export function BoProvider({ children }: { children: ReactNode }) {
  const [fleet, setFleet] = useState<FleetNode[]>(INITIAL_FLEET);
  const [connectors, setConnectors] = useState<UserConnector[]>(USER_CONNECTORS);
  const [selection, setSelection] = useState<BoSelection>({ type: "page", name: "Home" });
  const [copilotMode, setCopilotMode] = useState<CopilotMode>("docked");
  const [connectModal, setConnectModal] = useState<UserConnector | null>(null);

  // Live-ticking spend for protected active agents
  useEffect(() => {
    const t = setInterval(() => {
      setFleet((prev) =>
        prev.map((n) => {
          if (n.kind === "hub" || !n.protected || n.status !== "active" || n.tickRate <= 0) return n;
          const next = Math.min(n.budget * 0.98, n.spent + n.tickRate * (0.4 + Math.random()));
          return { ...n, spent: Math.round(next) };
        }),
      );
    }, 2200);
    return () => clearInterval(t);
  }, []);

  const select = useCallback((s: BoSelection) => setSelection(s), []);

  const toggleProtected = useCallback((id: string) => {
    setFleet((prev) => {
      const next = prev.map((n) => {
        if (n.id !== id || n.kind === "hub") return n;
        const protectedNext = !n.protected;
        return { ...n, protected: protectedNext, status: protectedNext ? ("active" as const) : ("idle" as const) };
      });
      const node = next.find((n) => n.id === id);
      if (node) setSelection({ type: "agent", id, name: node.name });
      return next;
    });
  }, []);

  const openConnect = useCallback((c: UserConnector) => setConnectModal(c), []);
  const closeConnect = useCallback(() => setConnectModal(null), []);
  const completeConnect = useCallback((id: string) => {
    setConnectors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: "connected", protected: true } : c)),
    );
    setConnectModal(null);
  }, []);

  const value = useMemo(
    () => ({
      fleet,
      setFleet,
      connectors,
      setConnectors,
      selection,
      select,
      copilotMode,
      setCopilotMode,
      toggleProtected,
      connectModal,
      openConnect,
      closeConnect,
      completeConnect,
    }),
    [
      fleet,
      connectors,
      selection,
      copilotMode,
      select,
      toggleProtected,
      connectModal,
      openConnect,
      closeConnect,
      completeConnect,
    ],
  );

  return <BoContext.Provider value={value}>{children}</BoContext.Provider>;
}

export function useBo() {
  const ctx = useContext(BoContext);
  if (!ctx) throw new Error("useBo must be used within BoProvider");
  return ctx;
}
