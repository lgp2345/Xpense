import { expect, it } from "vitest";
import type { PrintDraft } from "./contracts.js";
import { firstLayoutOverlap, overlayPages, planLayout } from "./layout.js";

const text = (name: string, y: number) => ({
  type: "text",
  name,
  readOnly: true,
  content: name,
  position: { x: 5, y },
  width: 70,
  height: 8,
});
function fixture(): PrintDraft {
  return {
    name: "测试",
    sceneCode: "rental.bill.collection",
    remark: null,
    isDefault: false,
    enabled: true,
    sortOrder: 0,
    template: {
      basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] },
      schemas: [[text("title", 5), text("应收合计", 105), text("经办人", 114)]],
    },
    paginationSettings: {
      showPageNumber: true,
      repeatHead: true,
      overflow: "auto",
      totals: { mode: "every", names: ["应收合计"] },
      signatures: { mode: "last", names: ["经办人"] },
    },
    fieldBindings: { tables: {} },
  };
}
it("预留最高页尾起点并独立安排签字、合计和页码", () => {
  const draft = fixture();
  const original = structuredClone(draft);
  const plan = planLayout(draft);
  expect(plan.body.basePdf.padding).toEqual([5, 5, 35, 5]);
  expect(plan.body.schemas.flat().map((c) => c.name)).toEqual(["title"]);
  const pages = overlayPages(plan, 2);
  expect(pages.map((p) => p.components.filter((c) => c.name === "经办人").length)).toEqual([0, 1]);
  expect(pages.map((p) => p.components.map((c) => c.content))).toEqual([
    ["整单应收", "第 1 页 / 共 2 页"],
    ["整单应收", "经办人", "第 2 页 / 共 2 页"],
  ]);
  expect(draft).toEqual(original);
});
it("拒绝错误引用、越界、签字遮挡以及没有正文的孤页", () => {
  for (const patch of [
    (d: PrintDraft) => d.paginationSettings.totals.names.push("unknown"),
    (d: PrintDraft) => d.template.schemas[0]?.push(text("越界", 136)),
    (d: PrintDraft) => d.template.schemas[0]?.push(text("重叠", 102)),
    (d: PrintDraft) => d.template.schemas.push([]),
  ]) {
    const d = fixture();
    patch(d);
    expect(() => planLayout(d)).toThrow();
  }
});
it("原生多页仅显示页码或没有页尾", () => {
  const d = fixture();
  d.template.schemas = [[text("first", 5)], [text("second", 5)]];
  d.paginationSettings.totals.names = [];
  d.paginationSettings.signatures.names = [];
  expect(overlayPages(planLayout(d), 2).map((p) => p.components.length)).toEqual([1, 1]);
  d.paginationSettings.showPageNumber = false;
  expect(overlayPages(planLayout(d), 2)).toEqual([]);
  expect(planLayout(d).body).toEqual(d.template);
});

it("限制模式拒绝旋转后超出纸边的签字栏", () => {
  const draft = fixture();
  draft.paginationSettings.showPageNumber = false;
  draft.paginationSettings.overflow = "limit";
  draft.paginationSettings.totals.names = [];
  draft.template.schemas = [
    [
      text("title", 5),
      {
        ...text("经办人", 125),
        width: 100,
        height: 10,
        rotate: 90,
      },
    ],
  ];
  expect(() => planLayout(draft)).toThrow("经办人：超出可打印区域");
});

it("绕中心旋转后按最高点保留页尾，刚好接触页码允许打印", () => {
  const draft = fixture();
  draft.paginationSettings.totals.names = [];
  const signature = { ...text("经办人", 89), rotate: -90 };
  draft.template.schemas = [[text("title", 5), signature]];
  const plan = planLayout(draft);
  expect(plan.footerTop).toBeCloseTo(58);
  expect(plan.body.basePdf.padding[2]).toBeCloseTo(82);
  expect(plan.signatures).toEqual([signature]);
  draft.template.schemas[0]?.push(text("末行", 51));
  expect(() => planLayout(draft)).toThrow("末行：超出可打印区域");
});

it("同页文本重叠仅提示，不阻止排版，忽略装饰图形和不同页的组件", () => {
  const d = fixture();
  const pages = d.template.schemas;
  pages[0]?.push(text("重复", 7));
  expect(planLayout(d).body.schemas[0]).toHaveLength(2);
  expect(firstLayoutOverlap(pages)).toEqual({ page: 1, names: ["title", "重复"] });
  expect(
    firstLayoutOverlap([
      [text("甲", 5), { ...text("边框", 5), type: "rectangle" }],
      [text("乙", 5)],
    ]),
  ).toBeUndefined();
});

it("旋转后与正文重叠时指出组件名，交换顺序也能发现", () => {
  const draft = fixture();
  const rotated = { ...text("斜排", 31), rotate: 45 };
  for (const components of [
    [text("title", 5), rotated],
    [rotated, text("title", 5)],
  ]) {
    draft.template.schemas = [[...components, text("应收合计", 105), text("经办人", 114)]];
    expect(planLayout(draft).body.schemas[0]).toEqual(components);
    expect(firstLayoutOverlap(draft.template.schemas)?.names).toEqual(
      components.map((c) => c.name),
    );
  }
});

it("无效旋转不打断设计器提示，打印时仍拒绝错误参数", () => {
  const d = fixture();
  d.template.schemas[0]?.push({ ...text("错误角度", 20), rotate: "abc" });
  expect(firstLayoutOverlap(d.template.schemas)).toBeUndefined();
  expect(() => planLayout(d)).toThrow("错误角度：旋转角度无效");
});
