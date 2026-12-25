import { describe, expect, it } from "vitest";
import { mapReceipt } from "./receipt-data.js";

const source = {
  receiptNumber: "RC-2026-000001",
  occurredOn: "2026-12-25",
  amountMinor: 100000,
  currencyCode: "CNY",
  dueMinor: 300000,
  propertyName: "示例公寓",
  spaces: [{ spaceId: "101", spacePath: [], spaceName: "101", spaceCode: null }],
  parties: [{ name: "张某", isPrimaryPayer: true }],
  lines: [{ label: "水费", periodStart: "2026-12-15", periodEnd: "2027-01-14", amountMinor: 0 }],
};
describe("收款单字段绑定", () => {
  it("多次收款只读本笔实收，模板切换只改变创建人", () => {
    const a = mapReceipt(source, "甲");
    expect(a).toMatchObject({
      paidMinor: 100000,
      dueMinor: 300000,
      creator: "甲",
      occurredOn: "2026-12-25",
      room: "101",
    });
    expect(mapReceipt(source, "乙")).toEqual({ ...a, creator: "乙" });
  });
  it("保留零金额、跨月账期和缺失字段", () => {
    const data = mapReceipt({ ...source, spaces: [] }, null);
    expect(data.lines).toEqual(source.lines);
    expect(data.room).toBeNull();
    expect(data.creator).toBeNull();
  });
});

it("门店抬头取房产名称，不输出收款 ID 或付款人姓名作为打印字段", () => {
  const data = mapReceipt(source, null);
  expect(data).toMatchObject({ propertyName: "示例公寓", receiptNumber: source.receiptNumber });
  expect(data).not.toHaveProperty("parties");
  expect(data).not.toHaveProperty("id");
});
it("租赁单位按完整层级并列，末级只出现一次，不使用内部编码", () => {
  const path = [
    { id: "x", name: "X房" },
    { id: "s", name: "S楼" },
  ];
  const data = mapReceipt(
    {
      ...source,
      spaces: [
        {
          spaceId: "a",
          spaceName: "A房间",
          spaceCode: "code",
          spacePath: [...path, { id: "a", name: "A房间" }],
        },
        { spaceId: "b", spaceName: "B房间", spaceCode: null, spacePath: path },
      ],
    },
    null,
  );
  expect(data.room).toBe("X房S楼A房间、X房S楼B房间");
});
