/** Channel / merchant marks for department agents. */

import type { ChannelKind } from "@/lib/demo/fleet";
import { BrandIcon } from "./BrandIcon";

export function ChannelLogo({ kind, size = 28 }: { kind: ChannelKind; size?: number }) {
  return <BrandIcon kind={kind} size={size} />;
}
