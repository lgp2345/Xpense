import { expect, it } from "vitest";
import { allocateReceipt } from "./allocation.rules.js";
import { buildPeriods } from "./period.rules.js";

const terms = { anchorDay: 15, startLocalDate: "2027-04-15", timezone: "Asia/Shanghai", months: 1 };
it("跨自然月按日历天分摊，账期及每日尾差精确补齐", () => {
  const days = allocateReceipt(9000n, buildPeriods(terms));
  expect(
    ["04", "05"].map((m) =>
      days.filter((d) => d.beijingDate.slice(5, 7) === m).reduce((n, d) => n + d.amountFen, 0n),
    ),
  ).toEqual([4800n, 4200n]);
  const shares = allocateReceipt(27001n, buildPeriods({ ...terms, months: 3 }));
  expect(
    [1, 2, 3].map((i) =>
      shares.filter((d) => d.ordinal === i).reduce((n, d) => n + d.amountFen, 0n),
    ),
  ).toEqual([9000n, 9000n, 9001n]);
  expect(shares.at(-1)?.amountFen).toBe(301n);
});
it("当地零点映射到北京日，每个服务日只计一次", () => {
  const days = allocateReceipt(19n, buildPeriods({ ...terms, timezone: "Pacific/Auckland" }));
  expect(days[0]).toMatchObject({ localDate: "2027-04-15", beijingDate: "2027-04-14" });
  expect(days).toHaveLength(30);
  expect(days.reduce((n, d) => n + d.amountFen, 0n)).toBe(19n);
});
