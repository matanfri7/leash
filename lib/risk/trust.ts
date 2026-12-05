import type { Decision } from "../types";

export const TRUST_DELTA = {
  chargedClean: 2,
  humanApproved: 1,
  engineDeclined: -10,
  humanDenied: -8,
  freeze: -25,
} as const;

export const DECLINE_AT = 70;

export function clampTrust(t: number) {
  return Math.max(0, Math.min(100, Math.round(t)));
}

/** reviewAt = clamp(30 + (trust − 50) / 5, 20, 40) */
export function reviewThreshold(trust: number) {
  return Math.max(20, Math.min(40, 30 + (trust - 50) / 5));
}

export function decideFromScore(score: number, trust: number): Decision {
  const reviewAt = reviewThreshold(trust);
  if (score < reviewAt) return "approve";
  if (score < DECLINE_AT) return "review";
  return "decline";
}
