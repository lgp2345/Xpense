import { expect, it } from "vitest";
import { quotaView } from "./quota.rules.js";
import { reviewQuota } from "./quota-batch.service.js";

it("长期调整默认保留本期临时额度，主动取消后使用长期值", () => {
  const member = quotaView({
    userId: "user",
    username: "同事",
    periodId: "period",
    version: 1,
    platformCap: null,
    temporary: "600000",
    longTerm: "100000",
    used: "0",
    orgLimit: "1000000",
    orgUsed: "0",
  });
  const change = { limit: "500000", duration: "longTerm" as const, keepTemporary: true };
  expect(reviewQuota(member, change)).toMatchObject({
    original: "100000",
    target: "500000",
    effective: "600000",
    reason: null,
  });
  expect(reviewQuota(member, { ...change, keepTemporary: false }).effective).toBe("500000");
  expect(reviewQuota({ ...member, platformCap: "300000" }, change).reason).toBe("超过平台上限");
});
