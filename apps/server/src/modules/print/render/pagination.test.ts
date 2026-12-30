import { PDFDocument, PDFName } from "@pdfme/pdf-lib";
import { table, text } from "@pdfme/schemas";
import {
  type MeasuredBox,
  type PrintDraft,
  planLayout,
  printTemplateSchema,
  renderDocument,
  sampleFor,
  toInputs,
} from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { loadNodeRuntime } from "./node-runtime.js";

function fixture(): PrintDraft {
  const head = ["序号", "项目"];
  const grid = {
    ...JSON.parse(JSON.stringify(table.propPanel.defaultSchema)),
    name: "grid",
    head,
    headWidthPercentages: [30, 70],
    position: { x: 5, y: 5 },
    width: 115,
    height: 20,
  };
  return {
    name: "示例",
    sceneCode: "rental.bill.collection",
    enabled: true,
    isDefault: false,
    remark: null,
    sortOrder: 0,
    template: printTemplateSchema.parse({
      basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] },
      schemas: [
        [
          grid,
          {
            name: "sign",
            type: "text",
            readOnly: true,
            content: "签字",
            fontSize: 11,
            position: { x: 5, y: 105 },
            width: 50,
            height: 9,
          },
        ],
      ],
    }),
    paginationSettings: {
      overflow: "auto",
      showPageNumber: true,
      repeatHead: true,
      totals: { mode: "last", names: [] },
      signatures: { mode: "last", names: ["sign"] },
    },
    fieldBindings: {
      tables: {
        grid: {
          columns: ["rowNumber", "feeName"],
          dataSource: "feeItems",
          confirmedHeaders: head,
          needsConfirmation: false,
        },
      },
    },
  };
}
const data = (name: string) => {
  const input = sampleFor("rental.bill.collection", "normal");
  input.tables.feeItems = Array.from({ length: 5 }, (_, i) => ({
    rowNumber: String(i + 1),
    feeName: i === 4 ? name : "租金",
  }));
  return input;
};
it("同样五行在最后一行换行时由一页变成两页，签字只在末页，所有行保留", async () => {
  const rt = await loadNodeRuntime();
  const d = fixture();
  const before = structuredClone(d);
  const fit = await renderDocument(rt, d, data("房租"));
  expect(await rt.pageCount(fit)).toBe(1);
  const pages = vi.spyOn(rt, "overlay");
  const layout = vi.spyOn(rt, "layout");
  const wrapping = data("房租".repeat(36));
  const result = await renderDocument(rt, d, wrapping);
  expect(await rt.pageCount(result)).toBe(2);
  expect(
    pages.mock.calls[0]?.[1].map((p) => p.components.filter((c) => c.name === "sign").length),
  ).toEqual([0, 1]);
  const index = layout.mock.calls.findLastIndex(([job]) =>
    job.template.schemas.flat().some((c) => c.name === "grid"),
  );
  const pagesMeasured: MeasuredBox[][] = await layout.mock.results[index]?.value;
  const ranges = pagesMeasured
    .flat()
    .filter((c) => c.name === "grid")
    .map((c) => c.__splitRange);
  expect(ranges).toEqual([
    { unit: "tableBody", start: 0, end: 4 },
    { unit: "tableBody", start: 4, end: 5 },
  ]);
  const pdf = await PDFDocument.load(result);
  for (const page of pdf.getPages())
    expect(page.node.Resources()?.lookup(PDFName.of("XObject"))).toBeDefined();
  expect(d).toEqual(before);
  d.paginationSettings.overflow = "limit";
  await expect(renderDocument(rt, d, wrapping)).rejects.toThrow(
    "内容超出模板范围，请调整版式、开启自动分页或切换模板",
  );
});
it("拒绝过高的表格行，固定签字栏按原生方式绘制完整输入", async () => {
  const rt = await loadNodeRuntime();
  const d = fixture();
  await expect(renderDocument(rt, d, data("租金".repeat(400)))).rejects.toThrow("grid");
  const sign = d.template.schemas[0]?.[1];
  if (!sign) throw Error("缺少签字栏");
  sign.content = "签字".repeat(80);
  const draw = vi.spyOn(text, "pdf");
  try {
    const pdf = await renderDocument(rt, d, data("房租"));
    expect(await rt.pageCount(pdf)).toBe(1);
    expect(draw.mock.calls.find(([p]) => p.schema.name === "sign")?.[0].value).toBe(sign.content);
  } finally {
    draw.mockRestore();
  }
});
it("无表头不强制重画，空表保留占位，关闭续页重复", async () => {
  const rt = await loadNodeRuntime();
  const d = fixture();
  const grid = d.template.schemas[0]?.[0];
  if (grid) grid.showHead = false;
  expect(planLayout(d).body.schemas[0]?.[0]?.repeatHead).toBe(false);
  expect(await rt.pageCount(await renderDocument(rt, d, sampleFor(d.sceneCode, "empty")))).toBe(1);
  if (grid) grid.showHead = true;
  d.paginationSettings.repeatHead = false;
  expect(planLayout(d).body.schemas[0]?.[0]?.repeatHead).toBe(false);
});

it("按实测表高恰满一页，再增加一行自动换页且不产生无内容尾页", async () => {
  const rt = await loadNodeRuntime();
  const d = fixture();
  const input = data("房租");
  const sign = d.template.schemas[0]?.[1];
  if (!sign) throw new Error("缺少签字");
  const measured = await rt.layout({ template: planLayout(d).body, inputs: toInputs(d, input) });
  const box = measured[0]?.[0];
  if (!box) throw new Error("缺少表格");
  sign.position.y = box.position.y + box.height;
  expect(await rt.pageCount(await renderDocument(rt, d, input))).toBe(1);
  input.tables.feeItems?.push({ rowNumber: "6", feeName: "电费" });
  expect(await rt.pageCount(await renderDocument(rt, d, input))).toBe(2);
});

it("拒绝注入分页区间，允许重叠表格并保留两组明细", async () => {
  const d = fixture();
  const grid = d.template.schemas[0]?.[0];
  if (!grid) throw new Error("缺少表格");
  grid.__splitRange = { unit: "tableBody", start: 1, end: 2 };
  expect(() => planLayout(d)).toThrow("grid");
  delete grid.__splitRange;
  d.template.schemas[0]?.push({ ...grid, name: "otherGrid" });
  const binding = d.fieldBindings.tables.grid;
  if (!binding) throw new Error("缺少绑定");
  d.fieldBindings.tables.otherGrid = binding;
  const rt = await loadNodeRuntime();
  const draw = vi.spyOn(table, "pdf");
  try {
    await renderDocument(rt, d, data("房租"));
    for (const name of ["grid", "otherGrid"]) {
      const rows = draw.mock.calls.flatMap(([p]) => {
        if (p.schema.name !== name) return [];
        const range = (p.schema as { __splitRange?: { start: number; end: number } }).__splitRange;
        return (JSON.parse(p.value) as string[][]).slice(range?.start, range?.end);
      });
      expect(rows.map((row) => row[0])).toEqual(["1", "2", "3", "4", "5"]);
    }
  } finally {
    draw.mockRestore();
  }
});

it("静态层随明细自动分页，每张纸只绘制一次且变量不递归", async () => {
  const rt = await loadNodeRuntime();
  const d = fixture();
  d.template.basePdf.staticSchema = [
    {
      type: "text",
      name: "header",
      readOnly: true,
      content: "{billNumber} · {currentPage}/{totalPages}",
      width: 110,
      height: 5,
      position: { x: 5, y: 0 },
      fontSize: 9,
    },
  ];
  const input = data("房租".repeat(36));
  input.values.billNumber = "001{currentPage}";
  const draw = vi.spyOn(text, "pdf");
  try {
    const bytes = await renderDocument(rt, d, input);
    expect(await rt.pageCount(bytes)).toBe(2);
    expect(
      draw.mock.calls.filter(([p]) => p.schema.name === "header").map(([p]) => p.value),
    ).toEqual(["001{currentPage} · 1/2", "001{currentPage} · 2/2"]);
  } finally {
    draw.mockRestore();
  }
});

it("按映射后的原表汇总一次，页尾和静态层支持只读公式，保留业务字面量", async () => {
  const d = fixture(),
    rt = await loadNodeRuntime();
  const sign = d.template.schemas.flat().find((c) => c.name === "sign");
  if (!sign) throw Error("缺少页尾");
  sign.content = "{grid.reduce((sum,row)=>sum+Number(row[0]),0)}";
  d.template.basePdf.staticSchema = [
    {
      ...sign,
      name: "calc",
      position: { x: 5, y: 125 },
      width: 110,
      content:
        "{billNumber} {(receivableAmount-receivedAmount).toFixed(2)} {currentPage}/{totalPages}",
    },
  ];
  const input = data("房租");
  Object.assign(input.values, {
    billNumber: "001{1+2}",
    receivableAmount: "1,100.30",
    receivedAmount: "100.10",
  });
  const draw = vi.spyOn(text, "pdf");
  try {
    await renderDocument(rt, d, input);
    expect(draw.mock.calls.find(([p]) => p.schema.name === "sign")?.[0].value).toBe("15");
    expect(draw.mock.calls.find(([p]) => p.schema.name === "calc")?.[0].value).toBe(
      "001{1+2} 1000.20 1/1",
    );
  } finally {
    draw.mockRestore();
  }
});

it("跨页前完成计算列和整表汇总，重复表头不计入签字区总计", async () => {
  const d = fixture();
  const binding = d.fieldBindings.tables.grid;
  const sign = d.template.schemas.flat().find((c) => c.name === "sign");
  if (!binding || !sign) throw Error("缺少表格或页尾");
  binding.columns = [
    {
      type: "formula",
      code: "double",
      expression: "{rowNumber * 2}",
      precision: 2,
      emptyValue: "dash",
    },
    "feeName",
  ];
  sign.content = "{grid.reduce((s,r)=>s+Number(r[0]),0).toFixed(2)}";
  const rt = await loadNodeRuntime();
  const generate = vi.spyOn(rt, "generate");
  const before = structuredClone(d);
  const bytes = await renderDocument(rt, d, data("房租".repeat(36)));
  expect(await rt.pageCount(bytes)).toBe(2);
  const inputs = generate.mock.calls.map(([job]) => job.inputs[0]);
  expect(JSON.parse(inputs[0]?.grid ?? "").map((r: string[]) => r[0])).toEqual([
    "2.00",
    "4.00",
    "6.00",
    "8.00",
    "10.00",
  ]);
  expect(inputs.at(-1)?.sign).toBe("30.00");
  expect(d).toEqual(before);
});
