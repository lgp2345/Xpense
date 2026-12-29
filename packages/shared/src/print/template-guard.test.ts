import { expect, it } from "vitest";
import { inspectDraft } from "./bindings.js";
import type { PrintDraft, PrintTemplate } from "./contracts.js";

const group = { names: [], mode: "last" as const };
const box = {
  name: "label",
  type: "text",
  readOnly: true,
  content: "签字",
  position: { x: 1, y: 1 },
  width: 5,
  height: 5,
};
function draft(patch: Partial<PrintTemplate["schemas"][number][number]>): PrintDraft {
  return {
    name: "测试",
    sceneCode: "rental.bill.collection",
    template: {
      basePdf: { width: 241, height: 140, padding: [0, 0, 0, 0] },
      schemas: [[{ ...box, ...patch }]],
    },
    fieldBindings: { tables: {} },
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
it("拒绝非法资源、表达式及几何", () => {
  for (const patch of [
    { type: "image", content: "https://invalid.example/" },
    { type: "image", content: "/tmp/demo" },
    { type: "image", content: "data:image/png;base64,YQ==" },
    { type: "html" },
    { width: Infinity },
    { position: { x: -1, y: 1 } },
    { bodyStyles: { fontName: "unknown" } },
    { content: "{foo.bar}" },
    { content: "{1+eval(2)}" },
    { content: "<script>bad()</script>" },
    { style: JSON.parse('{"__proto__":{}}') },
  ]) {
    expect(
      inspectDraft(draft(patch)).some((i) => i.kind === "fatal"),
      JSON.stringify(patch),
    ).toBe(true);
  }
});
it("跨页重名致命，合法图形和固定文案免绑定", () => {
  for (const type of ["line", "rectangle", "text"]) {
    const d = draft({ type });
    expect(inspectDraft(d)).toEqual([]);
    d.template.schemas.push([box]);
    expect(inspectDraft(d)[0]?.kind).toBe("fatal");
  }
});
it("检查未知引用和多变量声明", () => {
  for (const patch of [
    { content: "{unknown}" },
    {
      type: "multiVariableText",
      text: "{primaryPayerName}",
      variables: ["billNumber"],
      readOnly: false,
    },
  ])
    expect(inspectDraft(draft(patch))[0]?.kind).toBe("rebind");
});

it("校验内嵌图像的文件结构，拒绝只有签名或被截断的图片", () => {
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const jpeg =
    "data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9sAQwACAgICAgIDAgIDBQMDAwUGBQUFBQYIBgYGBgYICggICAgICAoKCgoKCgoKDAwMDAwMDg4ODg4PDw8PDw8PDw8P/90ABAAB/9oACAEBAAA/APwDr//Z";
  for (const content of [png, jpeg])
    expect(inspectDraft(draft({ type: "image", content }))).toEqual([]);
  for (const content of [
    "data:image/png;base64,iVBORw0KGgoA",
    "data:image/jpeg;base64,/9j/4AAQ",
    png.slice(0, -4),
    jpeg.slice(0, -4),
  ])
    expect(inspectDraft(draft({ type: "image", content }))[0]?.kind).toBe("fatal");
});

it("静态层校验固定组件、页码和场景字段，不允许动态表格、危险表达式及重名", () => {
  const d = draft({});
  const fixed = {
    ...box,
    name: "header",
    content: "{billNumber} 第 {currentPage} / {totalPages} 页",
  };
  d.template.basePdf.staticSchema = [fixed];
  expect(inspectDraft(d)).toEqual([]);
  d.template.basePdf.staticSchema = [{ ...fixed, content: "固定标题", readOnly: false }];
  expect(inspectDraft(d)).toEqual([]);
  d.template.basePdf.staticSchema = [{ ...fixed, content: "{unknown}" }];
  expect(inspectDraft(d)[0]?.kind).toBe("rebind");
  const patches: Partial<PrintTemplate["schemas"][number][number]>[] = [
    { name: box.name },
    { type: "image", content: "https://invalid.example/" },
    { type: "table", head: ["金额"], readOnly: false },
    { content: "{1+Function()}" },
    { position: { x: 241, y: 0 } },
    { type: "bad" },
    { __isSplit: true },
  ];
  for (const patch of patches) {
    d.template.basePdf.staticSchema = [{ ...fixed, ...patch }];
    expect(inspectDraft(d)[0]?.kind).toBe("fatal");
  }
});

it("只读正文和静态层允许算术、条件与金额格式化，继续限制其他组件", () => {
  const d = draft({ content: "{1+2} {(receivableAmount - receivedAmount).toFixed(2)}" });
  d.template.basePdf.staticSchema = [
    {
      ...box,
      name: "footer",
      content: '{Math.round(Number(spaceCount)) > 0 ? "有" : "无"} {currentPage}',
    },
  ];
  expect(inspectDraft(d)).toEqual([]);
  expect(inspectDraft(draft({ type: "qrcode", content: "{1+2}" }))[0]?.kind).toBe("fatal");
  expect(inspectDraft(draft({ content: "{unknownAmount + 1}" }))[0]?.kind).toBe("rebind");
  for (const expr of [
    "eval(1)",
    "Math.constructor(1)",
    "billNote[0]",
    "globalThis.process",
    "1;2",
    "x = 1",
    "{}.prototype",
    "a.repeat(100)",
    "1 +",
    "1 + 2)",
    "grid.reduce((s,r)=>s+r.constructor,0)",
  ]) {
    expect(inspectDraft(draft({ content: `{${expr}}` }))[0]?.kind, expr).toBe("fatal");
  }
});
