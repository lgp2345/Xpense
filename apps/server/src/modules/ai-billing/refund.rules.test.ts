import { expect, it } from "vitest";
import { buildPeriods } from "./period.rules.js";
import { rebuildRevenue } from "./refund.rules.js";

const periods = buildPeriods({
  startLocalDate: "2026-01-01",
  anchorDay: 1,
  months: 3,
  timezone: "Asia/Shanghai",
});
const receipt = {
  id: "r",
  kind: "receipt",
  amountFen: 27000n,
  originalEventId: null,
  businessDate: "2026-01-01",
  serviceEnd: null,
} as const;
const refund = {
  ...receipt,
  id: "a",
  kind: "refund",
  amountFen: 12000n,
  businessDate: "2026-02-12",
  serviceEnd: "2026-02-28",
} as const;
it("保护已结束期，更正替代原退款，尾差记在最后一天", () => {
  expect(rebuildRevenue(periods, [receipt, refund]).periodFen).toEqual([9000n, 6000n, 0n]);
  const fixed = rebuildRevenue(periods, [
    receipt,
    refund,
    { ...refund, id: "b", kind: "correct-refund", originalEventId: "a", amountFen: 10000n },
  ]);
  expect(fixed.periodFen).toEqual([9000n, 8000n, 0n]);
  expect(fixed.refundableFen).toBe(17000n);
  expect(fixed.shares.reduce((s, d) => s + d.amountFen, 0n)).toBe(17000n);
});
it("超过未结束期的部分记负调整，同日合并，禁止超退和错引", () => {
  const p = rebuildRevenue(periods, [
    receipt,
    { ...refund, amountFen: 20000n },
    { ...refund, id: "c", amountFen: 1n },
  ]);
  expect(p.adjustmentFen).toBe(-2001n);
  expect(p.shares.filter((d) => d.ordinal === 0)).toHaveLength(1);
  expect(() =>
    rebuildRevenue(periods, [
      receipt,
      refund,
      { ...receipt, id: "z", kind: "correct-receipt", originalEventId: "r", amountFen: 11999n },
    ]),
  ).toThrow(/退款/);
  expect(() =>
    rebuildRevenue(periods, [receipt, { ...refund, kind: "correct-refund", originalEventId: "r" }]),
  ).toThrow(/原记录/);
});
