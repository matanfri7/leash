/** Compact brand marks for connector / AI platform cards. */

import type { ConnectorKind } from "@/lib/demo/fleet";
import { BrandIcon } from "./BrandIcon";

export function ServiceLogo({ kind, size = 28 }: { kind: ConnectorKind; size?: number }) {
  return <BrandIcon kind={kind} size={size} />;
}
