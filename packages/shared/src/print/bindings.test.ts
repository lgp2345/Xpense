import { expect, it } from "vitest";
import { diffBindings } from "./binding-diff.js";
import { inspectDraft } from "./bindings.js";
import type { PrintDraft } from "./contracts.js";

function draft(head = ["项目", "金额"]): PrintDraft {
  const group = { names: [], mode: "last" as const };
  return {
    name: "测试",
    sceneCode: "rental.bill.collection",
    template: {
      basePdf: { width: 241, height: 140, padding: [0, 0, 0, 0] },
      schemas: [
        [{ name: "grid", type: "table", head, position: { x: 1, y: 1 }, width: 120, height: 40 }],
      ],
    },
    fieldBindings: {
      tables: {
        grid: {
          dataSource: "feeItems",
          columns: ["feeName", "amount"],
          confirmedHeaders: [...head],
          needsConfirmation: false,
        },
      },
    },
    paginationSettings: {
      overflow: "auto",
      repeatHead: true,
      showPageNumber: true,
      totals: group,
      signatures: group,
    },
    enabled: true,
    isDefault: false,
    sortOrder: 0,
    remark: null,
  };
}
it("保留单列改名，增删重排须定位列号", () => {
  expect(diffBindings(draft(), draft(["名称", "金额"]))).toEqual([]);
  for (const head of [["金额", "项目"], ["项目"], ["项目", "金额", "备注"]]) {
    expect(diffBindings(draft(), draft(head))).toContainEqual(
      expect.objectContaining({ kind: "rebind", component: "grid", column: expect.any(Number) }),
    );
  }
});
it("同名列移动即使标题数组没变也需要确认，改名不推断绑定", () => {
  const a = draft(["费用", "费用"]);
  const b = structuredClone(a);
  Object.assign(b.template.schemas[0]?.[0] ?? {}, { headWidthPercentages: [30, 70] });
  expect(diffBindings(a, b)).toContainEqual(
    expect.objectContaining({ component: "grid", kind: "rebind" }),
  );
  Object.assign(b.template.schemas[0]?.[0] ?? {}, { name: "copy" });
  expect(diffBindings(a, b).map((i) => i.component)).toEqual(
    expect.arrayContaining(["grid", "copy"]),
  );
});
it("切换场景和缺失页尾保留定位", () => {
  const a = draft();
  Object.assign(a.fieldBindings.tables.grid ?? {}, { columns: ["feeName", "quantity"] });
  expect(inspectDraft(a)).toEqual([]);
  const b = structuredClone(a);
  b.sceneCode = "rental.bill.deposit";
  b.paginationSettings.totals.names = ["missing"];
  expect(diffBindings(a, b)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ component: "grid", column: 2 }),
      expect.objectContaining({ component: "missing" }),
    ]),
  );
});
it("保存时检查已经确认的顺序及标志", () => {
  const a = draft();
  Object.assign(a.fieldBindings.tables.grid ?? {}, { confirmedHeaders: ["金额", "项目"] });
  expect(inspectDraft(a)[0]?.kind).toBe("rebind");
  const b = draft();
  Object.assign(b.fieldBindings.tables.grid ?? {}, { needsConfirmation: true });
  expect(inspectDraft(b)[0]?.kind).toBe("rebind");
});
