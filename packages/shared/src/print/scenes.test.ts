import { expect, it } from "vitest";
import { fieldsFor } from "./fields.js";
import { sampleFor } from "./samples.js";
import { sceneFor } from "./scenes.js";

const period = sceneFor("period"),
  deposit = sceneFor("deposit");
it("T01 锁定两个场景、字段白名单及接口模型", () => {
  expect(period).toBe("rental.bill.collection");
  expect(deposit).toBe("rental.bill.deposit");
  const base =
    "billNumber dueDate currencyCode billNote propertyName contractNumber primaryPayerName tenantNames tenantCount spaceNames spaceCodes spacePaths spaceCount printedBy printDate printDateTime receivableAmount receivableAmountUpper receivedAmount receivedAmountUpper refundedAmount outstandingAmount outstandingAmountUpper refundableAmount tenantItems spaceItems feeItems";
  for (const scene of [period, deposit]) {
    const extras =
      scene === period
        ? "periodStart periodEnd billingPeriod rentItems rentTotal meterItems meterTotal waterItems waterTotal electricityItems electricityTotal fixedFeeItems fixedFeeTotal extraFeeItems extraFeeTotal adjustmentItems adjustmentTotal"
        : "depositItems depositTotal";
    const fields = fieldsFor(scene);
    expect(fields.map((f) => f.code).sort()).toEqual(`${base} ${extras}`.split(" ").sort());
    for (const f of fields) {
      expect(f.scenes).toContain(scene);
      expect(f.description).toBeTruthy();
      if (f.type === "table")
        expect(new Set(f.columns.map((c) => c.code)).size).toBe(f.columns.length);
    }
  }
});
it.each([period, deposit])("五种样例确定且遵循列白名单 %s", (scene) => {
  for (const kind of ["normal", "long", "multi", "empty", "zero"] as const) {
    const data = sampleFor(scene, kind);
    expect(data).toEqual(sampleFor(scene, kind));
    expect([...Object.keys(data.tables), ...Object.keys(data.values)].sort()).toEqual(
      fieldsFor(scene)
        .map((f) => f.code)
        .sort(),
    );
    for (const f of fieldsFor(scene))
      if (f.type === "table")
        for (const row of data.tables[f.code] ?? [])
          expect(Object.keys(row).sort()).toEqual(f.columns.map((c) => c.code).sort());
  }
  expect(sampleFor(scene, "empty").tables.feeItems).toEqual([]);
  expect(sampleFor(scene, "zero").values.receivableAmount).toBe("0.00");
  expect(sampleFor(scene, "multi").tables.feeItems?.length).toBeGreaterThan(20);
});

it("按场景锁定主体和费用明细列序", () => {
  const simple = "rowNumber feeName amount note";
  const dated = "rowNumber feeName periodStart periodEnd amount note";
  const fixed = "rowNumber feeName periodStart periodEnd quantity unitPrice amount note";
  const meter =
    "rowNumber feeName periodStart periodEnd previousReading currentReading quantity unitPrice amount note";
  const subject = {
    tenantItems: "rowNumber tenantName isPrimaryPayer",
    spaceItems: "rowNumber spaceName spaceCode spacePath",
  };
  for (const scene of [period, deposit]) {
    const columns = Object.fromEntries(
      fieldsFor(scene)
        .filter((f) => f.type === "table")
        .map((f) => [f.code, f.columns.map((c) => c.code).join(" ")]),
    );
    expect(columns).toEqual(
      scene === period
        ? {
            ...subject,
            feeItems: meter,
            rentItems: fixed,
            meterItems: meter,
            waterItems: meter,
            electricityItems: meter,
            fixedFeeItems: fixed,
            extraFeeItems: dated,
            adjustmentItems: dated,
          }
        : { ...subject, feeItems: simple, depositItems: simple },
    );
  }
});
