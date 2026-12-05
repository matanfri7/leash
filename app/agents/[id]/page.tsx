import { Suspense } from "react";
import AgentDetail from "@/components/AgentDetail";

export default function AgentPage() {
  return (
    <Suspense fallback={<p className="p-8 text-slate-400">Loading agent…</p>}>
      <AgentDetail />
    </Suspense>
  );
}
