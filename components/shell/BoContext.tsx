"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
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
  setCopilotMode: (m: CopilotMode) => void;
  toggleHarness: (id: string) => void;
};

const BoContext = createContext<BoContextValue | null>(null);

export function BoProvider({ children }: { children: ReactNode }) {
  const [fleet, setFleet] = useState<FleetNode[]>(INITIAL_FLEET);
  const [connectors, setConnectors] = useState<UserConnector[]>(USER_CONNECTORS);
  const [selection, setSelection] = useState<BoSelection>({ type: "page", name: "Fleet map" });
  const [copilotMode, setCopilotMode] = useState<CopilotMode>("docked");

  const select = useCallback((s: BoSelection) => setSelection(s), []);

  const toggleHarness = useCallback((id: string) => {
    setFleet((prev) => {
      const next = prev.map((n) => (n.id === id && n.id !== "hub" ? { ...n, harnessOn: !n.harnessOn } : n));
      const node = next.find((n) => n.id === id);
      if (node) setSelection({ type: "agent", id, name: node.name });
      return next;
    });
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
      toggleHarness,
    }),
    [fleet, connectors, selection, copilotMode, select, toggleHarness],
  );

  return <BoContext.Provider value={value}>{children}</BoContext.Provider>;
}

export function useBo() {
  const ctx = useContext(BoContext);
  if (!ctx) throw new Error("useBo must be used within BoProvider");
  return ctx;
}
