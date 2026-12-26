import { ok } from "node:assert/strict";
import { fieldsFor, sceneFor } from "@xpense/shared";
import { expect, it } from "vitest";
import { printBill } from "../../../test/print-bill-fixtures.js";
import { chargeLine } from "../../rental/period-charge.rules.js";
import { buildBillData } from "./bill-data.js";

const ctx = {
  printedBy: "经办员",
  now: new Date("2026-12-25T16:00:01Z"),
  timeZone: "Asia/Shanghai",
};
it("T02 从单张账单提取快照、费用明细和实时余额", () => {
  const bill = printBill();
  bill.lines.reverse();
  const { values, tables } = buildBillData(bill, ctx);
  expect(values).toMatchObject({
    receivableAmount: "2,450.00",
    receivedAmount: "1,000.00",
    outstandingAmount: "1,450.00",
    receivableAmountUpper: "贰仟肆佰伍拾元整",
    meterTotal: "350.00",
    waterTotal: "50.00",
    electricityTotal: "300.00",
    extraFeeTotal: "0.00",
    printDateTime: "2026-12-26 00:00:01",
    printDate: "2026-12-26",
    printedBy: "经办员",
    billingPeriod: "2026-12-01 至 2026-12-31",
  });
  expect(tables.feeItems?.map((r) => [r.rowNumber, r.feeName, r.quantity, r.unitPrice])).toEqual([
    ["1", "房租", "1", "2,000.00"],
    ["2", "水费", "10", "5.00"],
    ["3", "电费", "200", "1.50"],
    ["4", "物业费", "1", "100.00"],
  ]);
  expect(bill.lines[0]?.kind).toBe("fixed_fee");
});
it("快照顺序与读服务的资金变动相互独立，缺失主付款人不回填", () => {
  const bill = printBill();
  bill.snapshot.parties.unshift({ tenantId: "other-private", name: "李四", isPrimaryPayer: false });
  ok(bill.snapshot.parties[0]);
  Object.assign(bill.snapshot.parties[0], {
    phone: "private-phone",
    documentNumber: "private-document",
  });
  const original = buildBillData(bill, ctx);
  expect(original.values).toMatchObject({
    tenantNames: "李四、张三",
    primaryPayerName: "张三",
    spacePaths: "A 栋 / 301、A 栋 / 302",
  });
  expect(JSON.stringify(original)).not.toMatch(
    /private|water-start|tenantId|documentNumber|phone|contractId|spaceId/,
  );
  bill.contractNumber = "新编号";
  bill.propertyName = "新房产";
  ok(bill.financial);
  bill.financial.receivedMinor = 200000;
  const changed = buildBillData(bill, ctx);
  expect(changed.values).toEqual({
    ...original.values,
    receivedAmount: "2,000.00",
    receivedAmountUpper: "贰仟元整",
  });
  expect(changed.tables).toEqual(original.tables);
  ok(bill.snapshot.parties[1]);
  bill.snapshot.parties[1].isPrimaryPayer = false;
  expect(buildBillData(bill, ctx).values.primaryPayerName).toBe("—");
});
it("折算租金、负调整、零读数与不同精度水电，行金额不反算", () => {
  const bill = printBill();
  ok(bill.lines[0]);
  Object.assign(bill.lines[0], {
    periodStart: "2026-11-21",
    periodEnd: "2026-12-05",
    coveredDays: 15,
    amountMinor: 100000,
  });
  ok(bill.lines[1]?.feeSnapshot);
  Object.assign(bill.lines[1].feeSnapshot, {
    startReading: "0.0000",
    endReading: "0.1",
    unitPrice: "2.0012",
  });
  ok(bill.lines[2]?.feeSnapshot);
  Object.assign(bill.lines[2].feeSnapshot, {
    startReading: "9007199254740992.1",
    endReading: "9007199254740992.1001",
  });
  bill.lines.push(
    chargeLine({ kind: "termination_adjustment", label: "调整", amountMinor: -1230, sortOrder: 5 }),
  );
  bill.financial = null;
  const { values, tables } = buildBillData(bill, ctx);
  expect(tables.rentItems?.[0]).toMatchObject({
    periodStart: "2026-11-21",
    periodEnd: "2026-12-05",
    quantity: "—",
    unitPrice: "—",
    amount: "1,000.00",
  });
  expect(tables.meterItems?.[0]).toMatchObject({
    previousReading: "0",
    quantity: "0.1",
    unitPrice: "2.0012",
    amount: "50.00",
  });
  expect(tables.meterItems?.[1]?.quantity).toBe("0.0001");
  expect(tables.adjustmentItems?.[0]?.amount).toBe("-12.30");
  expect(values).toMatchObject({
    adjustmentTotal: "-12.30",
    receivedAmount: "—",
    receivableAmount: "2,450.00",
  });
});
it("余额缺省、零值、结算关联和读取错误分别处理", () => {
  const bill = printBill();
  const zero = buildBillData(bill, ctx);
  expect(zero.values.refundableAmount).toBe("0.00");
  bill.settlementId = "settled";
  ok(bill.financial);
  bill.financial.refundedMinor = 300;
  expect(buildBillData(bill, ctx).values).toMatchObject({
    receivedAmount: "1,000.00",
    refundedAmount: "3.00",
    outstandingAmount: "—",
    refundableAmount: "—",
    outstandingAmountUpper: "—",
  });
  delete bill.financial;
  expect(buildBillData(bill, ctx).values.receivedAmount).toBe("—");
  Object.defineProperty(bill, "financial", {
    get() {
      throw new Error("余额读取失败");
    },
  });
  expect(() => buildBillData(bill, ctx)).toThrow("余额读取失败");
});
it("同合同两张押金账单不串账，不泄漏账期字段和费用列", () => {
  const bill = printBill("deposit");
  bill.history = [printBill("deposit", true)];
  const { values, tables } = buildBillData(bill, ctx);
  expect(values).toMatchObject({
    receivableAmount: "4,000.00",
    depositTotal: "4,000.00",
    receivedAmount: "0.00",
  });
  expect(tables.depositItems).toEqual([
    { rowNumber: "1", feeName: "租赁押金", amount: "4,000.00", note: "—" },
  ]);
  expect([...Object.keys(values), ...Object.keys(tables)].sort()).toEqual(
    fieldsFor(sceneFor("deposit"))
      .map((f) => f.code)
      .sort(),
  );
});
it("外币保留原数值，空表保留空数组供绑定层生成占位行", () => {
  const bill = printBill();
  bill.currencyCode = "USD";
  bill.lines = [];
  bill.snapshot.spaces = [];
  bill.snapshot.parties = [];
  const { values, tables } = buildBillData(bill, ctx);
  expect(values).toMatchObject({
    currencyCode: "USD",
    receivableAmount: "2,450.00",
    receivableAmountUpper: "—",
    meterTotal: "0.00",
    spaceNames: "—",
    tenantCount: "0",
  });
  expect(Object.values(tables).every((t) => !t.length)).toBe(true);
});
