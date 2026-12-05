import { Suspense } from "react";
import RequestDetail from "@/components/RequestDetail";

export default function RequestPage() {
  return (
    <Suspense fallback={<p className="p-8 text-slate-400">Loading request…</p>}>
      <RequestDetail />
    </Suspense>
  );
}
