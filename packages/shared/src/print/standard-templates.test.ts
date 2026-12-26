import { expect, it } from "vitest";
import { inspectDraft } from "./bindings.js";
import { toInputs } from "./inputs.js";
import { sampleFor } from "./samples.js";
import { standardTemplates } from "./standard-templates.js";

it("两张标准联单使用独立画布和列映射，部分收款不改变应收合计", () => {
  const templates = standardTemplates();
  expect(templates.map((t) => t.draft.name)).toEqual(["标准账单收款单", "标准押金收款单"]);
  expect(templates.flatMap((t) => inspectDraft(t.draft))).toEqual([]);
  for (const [i, { draft, id }] of templates.entries()) {
    expect(id).toBe(`632803c7-3fce-43be-886b-0ad82eb7d30${i + 1}`);
    expect(draft.template.basePdf).toEqual({ width: 241, height: 140, padding: [5, 5, 5, 5] });
    const grid = draft.template.schemas.flat().find((c) => c.type === "table");
    if (!grid) throw Error("缺表");
    expect(grid.head).toEqual(
      i
        ? ["序号", "押金项目", "金额（元）", "备注"]
        : ["收费项目", "上期读数", "本期读数", "数量", "单价", "金额（元）", "备注"],
    );
    expect(draft.fieldBindings.tables[grid.name]?.columns).toEqual(
      i
        ? ["rowNumber", "feeName", "amount", "note"]
        : [
            "feeName",
            "previousReading",
            "currentReading",
            "quantity",
            "unitPrice",
            "amount",
            "note",
          ],
    );
    const data = sampleFor(draft.sceneCode, "normal");
    for (const receivedAmount of ["1,000.00", "0.00"]) {
      data.values.receivedAmount = receivedAmount;
      const [input] = toInputs(draft, data);
      expect(input.receivableAmount).toBe(i ? "4,000.00" : "2,450.00");
      expect(input.receivedAmount).toBeUndefined();
    }
    grid.head = [];
  }
  expect(standardTemplates().flatMap((t) => inspectDraft(t.draft))).toEqual([]);
});
