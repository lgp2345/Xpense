import { expect, it } from "vitest";
import { effectiveQuota } from "./quota.rules.js";

it("平台降额保留组织原值", () => {
  const input = {
    orgLimit: 1000000n,
    orgUsed: 1200000n,
    used: 800000n,
    platformCap: 500000n,
    temporary: 1000000n,
    longTerm: 800000n,
  };
  const now = effectiveQuota(input);
  const restored = effectiveQuota({ ...input, platformCap: null });
  const next = effectiveQuota({ ...input, platformCap: null, temporary: null });
  expect([now.effective, now.personalRemaining, restored.effective, next.effective]).toEqual([
    500000n,
    0n,
    1000000n,
    800000n,
  ]);
  expect(now.orgRemaining).toBe(0n);
  expect(effectiveQuota({ ...input, temporary: 0n }).effective).toBe(0n);
  expect(
    effectiveQuota({ ...input, platformCap: null, longTerm: null, temporary: null }),
  ).toMatchObject({ basis: "organization", effective: null, personalRemaining: null });
});
