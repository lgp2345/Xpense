import { expect, it } from "vitest";
import { purchaseAmounts } from "./subscription.service.js";
import { open } from "./subscription.test-fixture.js";

it("采购应收及优惠只使用整数分，不允许超过应收", () => {
  expect(purchaseAmounts(open)).toEqual({ paidFen: 27000n, dueFen: 29700n, discountFen: 2700n });
  expect(() => purchaseAmounts({ ...open, paidFen: "29701" })).toThrow();
  expect(() => purchaseAmounts({ ...open, rentFen: "9223372036854775807" })).toThrow();
});
