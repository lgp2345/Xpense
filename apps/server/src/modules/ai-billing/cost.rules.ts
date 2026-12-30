import type { AiCostStatus } from "@xpense/shared";
import type { UsageEvidence } from "../ai-chat/model-usage.js";
import type { Rates } from "./price.rules.js";
export type Assessment = {
  confirmed: bigint | null;
  state: AiCostStatus;
  cost8: bigint | null;
  reason: string | null;
};
export function fixed8(value: string) {
  const [a, b = ""] = value.split(".");
  return BigInt(a + b.padEnd(8, "0"));
}
export function decimal8(value: bigint) {
  return `${value / 100000000n}.${(value % 100000000n).toString().padStart(8, "0")}`;
}
export function assessUsage(e: UsageEvidence, p: Rates | null): Assessment {
  const { input, output, total, cacheHit } = e;
  if (!p || input === null || output === null || e.reason)
    return { confirmed: total, state: "pending", cost8: null, reason: e.reason ?? "missing-price" };
  const hit = cacheHit ?? 0n,
    estimate = cacheHit === null && fixed8(p.rateHit) !== fixed8(p.rateMiss);
  const raw =
    hit * fixed8(p.rateHit) + (input - hit) * fixed8(p.rateMiss) + output * fixed8(p.rateOutput);
  return {
    confirmed: total,
    state: estimate ? "estimated" : "calculated",
    cost8: (raw + 500000n) / 1000000n,
    reason: estimate ? "missing-cache" : null,
  };
}
export function diffAssessment(old: Assessment | null, next: Assessment) {
  return {
    tokens: (next.confirmed ?? old?.confirmed ?? 0n) - (old?.confirmed ?? 0n),
    cost8: (next.cost8 ?? 0n) - (old?.cost8 ?? 0n),
    previous: old?.state,
    next: next.state,
  };
}
