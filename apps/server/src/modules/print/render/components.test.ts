import * as schemas from "@pdfme/schemas";
import {
  type PrintComponent,
  type PrintDraft,
  renderDocument,
  sampleFor,
  selectPrintPlugins,
  standardTemplates,
} from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { loadNodeRuntime } from "./node-runtime.js";

const names = [
  "text",
  "multiVariableText",
  "table",
  "list",
  "line",
  "rectangle",
  "ellipse",
  "image",
  "svg",
  "signature",
  "qrcode",
  "dateTime",
  "date",
  "time",
  "select",
  "checkbox",
  "radioGroup",
  "circleMark",
  "ean13",
  "code128",
];

it("官方 20 种插件可以同时在正文和静态层生成 PDF", async () => {
  const plugins = selectPrintPlugins(schemas);
  expect(Object.keys(plugins)).toEqual(names);
  const seed = standardTemplates()[0]?.draft;
  if (!seed) throw Error("缺少样单");
  const rt = await loadNodeRuntime();
  const data = sampleFor(seed.sceneCode, "normal");
  const components = Object.values(plugins).map(({ propPanel }, i) => {
    const c: PrintComponent = JSON.parse(JSON.stringify(propPanel.defaultSchema));
    c.name = c.type;
    c.position = { x: 10 + 170 * (i % 2), y: 10 + Math.floor(i / 2) * 62 };
    if (c.type === "table") {
      c.head = ["费用", "金额", "备注"];
      c.height = 50;
    }
    if (c.type === "text" || c.type === "qrcode")
      Object.assign(c, { readOnly: true, content: "{billNumber}" });
    if (c.type === "multiVariableText")
      Object.assign(c, { text: "{billNumber}", variables: ["billNumber"] });
    if (c.type === "signature")
      c.content =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    if (["checkbox", "radioGroup", "circleMark"].includes(c.type)) c.content = "true";
    return c;
  });
  const draft: PrintDraft = {
    ...seed,
    template: {
      basePdf: {
        width: 350,
        height: 650,
        padding: [5, 5, 5, 5],
        staticSchema: components.map((c) => ({ ...structuredClone(c), name: `fixed_${c.name}` })),
      },
      schemas: [components],
    },
    paginationSettings: {
      ...seed.paginationSettings,
      showPageNumber: false,
      totals: { names: [], mode: "last" },
      signatures: { names: [], mode: "last" },
    },
    fieldBindings: {
      tables: {
        table: {
          dataSource: "feeItems",
          columns: ["feeName", "amount", "note"],
          confirmedHeaders: ["费用", "金额", "备注"],
          needsConfirmation: false,
        },
      },
    },
  };
  const before = structuredClone(draft);
  data.tables.feeItems = [{ feeName: "物业费", amount: "1.00", note: "测试" }];
  const draws = Object.values(plugins).map((plugin) => vi.spyOn(plugin, "pdf"));
  try {
    const bytes = await renderDocument(rt, draft, data);
    expect(await rt.pageCount(bytes)).toBe(1);
    for (const [i, draw] of draws.entries()) {
      const values = draw.mock.calls.map(([arg]) => arg.value);
      expect(values.length, names[i]).toBeGreaterThanOrEqual(2);
      if (["line", "rectangle", "ellipse"].includes(names[i] ?? "")) continue;
      expect(values.slice(0, 2).every(Boolean), names[i]).toBe(true);
    }
    expect(draft).toEqual(before);
  } finally {
    vi.restoreAllMocks();
  }
}, 30000);

it("多页列表保持项目顺序，静态多变量文本逐页解析，日期和条码读取账单字段", async () => {
  const seed = standardTemplates()[0]?.draft;
  if (!seed) throw Error("缺少样单");
  const data = sampleFor(seed.sceneCode, "normal");
  const rt = await loadNodeRuntime();
  const items = Array.from({ length: 32 }, (_, i) => String(i + 1));
  const make = (
    type: keyof ReturnType<typeof selectPrintPlugins>,
    name: string,
    x: number,
    y: number,
    content: string,
  ): PrintComponent => ({
    ...JSON.parse(JSON.stringify(selectPrintPlugins(schemas)[type].propPanel.defaultSchema)),
    name,
    content,
    position: { x, y },
  });
  const draft: PrintDraft = {
    ...seed,
    template: {
      basePdf: {
        width: 180,
        height: 90,
        padding: [10, 5, 5, 5],
        staticSchema: [
          {
            ...make("multiVariableText", "stamp", 5, 1, "{}"),
            text: "{billNumber} {currentPage}/{totalPages}",
            variables: ["billNumber", "currentPage", "totalPages"],
            height: 8,
            width: 100,
          },
        ],
      },
      schemas: [
        [
          make("date", "dueDate", 5, 10, "2001/01/01"),
          make("code128", "billNumber", 65, 10, "demo"),
          make("list", "items", 5, 35, JSON.stringify(items)),
        ],
      ],
    },
    paginationSettings: {
      ...seed.paginationSettings,
      showPageNumber: false,
      totals: { names: [], mode: "last" },
      signatures: { names: [], mode: "last" },
    },
    fieldBindings: { tables: {} },
  };
  const list = vi.spyOn(schemas.list, "pdf"),
    stamp = vi.spyOn(schemas.text, "pdf"),
    barcode = vi.spyOn(schemas.barcodes.code128, "pdf"),
    date = vi.spyOn(schemas.date, "pdf");
  try {
    const bytes = await renderDocument(rt, draft, data);
    const count = await rt.pageCount(bytes);
    expect(count).toBeGreaterThan(1);
    expect(
      list.mock.calls.flatMap(([arg]) => {
        const { start, end } = schemas.getListItemRange(arg.schema) ?? {
          start: 0,
          end: items.length,
        };
        return JSON.parse(arg.value).slice(start, end);
      }),
    ).toEqual(items);
    expect(
      stamp.mock.calls.filter(([a]) => a.schema.name === "stamp").map(([a]) => a.value),
    ).toEqual(
      Array.from({ length: count }, (_, i) => `${data.values.billNumber} ${i + 1}/${count}`),
    );
    expect(barcode.mock.calls[0]?.[0].value).toBe(data.values.billNumber);
    expect(date.mock.calls[0]?.[0].value).toBe(`${data.values.dueDate}T00:00:00`);
  } finally {
    vi.restoreAllMocks();
  }
});
