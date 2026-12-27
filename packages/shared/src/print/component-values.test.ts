import { expect, it } from "vitest";
import { inspectDraft } from "./bindings.js";
import { componentValue } from "./component-values.js";
import { toInputs } from "./inputs.js";
import { sampleFor } from "./samples.js";
import { standardTemplates } from "./standard-templates.js";
import type { PrintComponent } from "./template-guard.js";

function item(type: string, content: string, name = type): PrintComponent {
  return { type, name, content, width: 40, height: 10, position: { x: 5, y: 5 } };
}
function fixture() {
  const seed = standardTemplates()[0]?.draft;
  if (!seed) throw Error("缺少样单");
  seed.template.schemas = [[]];
  seed.fieldBindings.tables = {};
  seed.paginationSettings.totals.names = [];
  seed.paginationSettings.signatures.names = [];
  return seed;
}

it("日期时间保留组织本地时间，校验闰日、时分秒和条码校验位", () => {
  const value = (type: string, content: string) => componentValue(item(type, content), content);
  expect(value("date", "2024/02/29")).toBe("2024-02-29T00:00:00");
  expect(value("time", "2026-12-31 00:00:01")).toBe("00:00:01");
  expect(value("dateTime", "2026/12/31 23:59")).toBe("2026-12-31T23:59");
  expect(value("dateTime", "2026-12-31 23:59:59")).toBe("2026-12-31T23:59:59");
  expect(value("ean13", "4006381333931")).toBe("4006381333931");
  expect(value("ean13", "400638133393")).toBe("400638133393");
  expect(value("code128", "001-ZD")).toBe("001-ZD");
  expect(value("radioGroup", "是")).toBe("true");
  expect(value("circleMark", "否")).toBe("false");
  expect(() => value("date", "2025-02-29")).toThrow();
  expect(() => value("time", "24:00")).toThrow();
  expect(() => value("dateTime", "2026-04-31 03:31")).toThrow();
  expect(() => value("ean13", "4006381333932")).toThrow();
  expect(() => value("code128", "账单")).toThrow();
});
it("正文日期和条码按 Field Name 取值，固定控件保留设计状态，静态表格无需映射", () => {
  const draft = fixture();
  draft.template.schemas = [
    [
      item("date", "2024/01/01", "dueDate"),
      item("code128", "sample", "billNumber"),
      item("checkbox", "true"),
      { ...item("select", "CNY"), options: ["CNY", "USD"] },
      item("list", '["一","二"]'),
    ],
  ];
  draft.template.basePdf.staticSchema = [{ ...item("table", '[["甲","乙"]]'), head: ["A", "B"] }];
  const data = sampleFor(draft.sceneCode, "normal");
  expect(toInputs(draft, data)[0]).toEqual({
    dueDate: data.values.dueDate,
    billNumber: data.values.billNumber,
    checkbox: "true",
    select: "CNY",
    list: '["一","二"]',
  });
});
it("两个图层都能使用内联矢量图和空签名，拒绝脚本、外链、非法选项及不完整的表格", () => {
  const draft = fixture();
  const logo = item(
    "svg",
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><path d="M1 1 L30 1" style="stroke:#123456;"/></svg>',
  );
  draft.template.schemas = [[logo, item("signature", "")]];
  expect(inspectDraft(draft)).toEqual([]);
  draft.template.schemas = [[]];
  for (const c of [
    item("svg", '<svg><path style="background: red;"/></svg>'),
    item("svg", '<svg onload="alert(1)"></svg>'),
    item("svg", '<svg><image href="https://example.invalid"/></svg>'),
    item("svg", '<svg><path fill="url(//host)"/></svg>'),
    item("svg", '<svg><path style="fill:url(https://example.invalid)"/></svg>'),
    item("svg", "<svg><script>bad()</script></svg>"),
    item("svg", "<svg><foreignObject/></svg>"),
    item("svg", "<svg><path></svg>"),
    item("signature", "https://example.invalid"),
    item("signature", "data:image/png;base64,YQ=="),
    item("list", '[{"x":1}]'),
    { ...item("select", "USD"), options: ["CNY"] },
    item("checkbox", "maybe"),
    { ...item("table", '[["缺列"]]'), head: ["A", "B"] },
    item("unsupported", ""),
  ]) {
    draft.template.basePdf.staticSchema = [c];
    expect(inspectDraft(draft)[0]?.kind, c.type).toBe("fatal");
    draft.template.basePdf.staticSchema = [];
    draft.template.schemas = [[c]];
    if (c.type !== "table") expect(inspectDraft(draft)[0]?.kind, c.type).toBe("fatal");
    draft.template.schemas = [[]];
  }
});
