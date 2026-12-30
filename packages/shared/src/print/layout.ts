import { inspectDraft } from "./bindings.js";
import type { PrintDraft, PrintTemplate } from "./contracts.js";
import type { PrintComponent } from "./template-guard.js";

export type LayoutPlan = {
  body: PrintTemplate;
  footerTop: number;
  pageNumberTop: number;
  totals: PrintComponent[];
  signatures: PrintComponent[];
  settings: PrintDraft["paginationSettings"];
};
export type MeasuredBox = Pick<
  PrintComponent,
  "name" | "type" | "position" | "width" | "height"
> & {
  rotate?: unknown;
  __splitRange?: { unit: string; start: number; end?: number };
};
const pageNumberHeight = 7;
const tolerance = 0.01;
const shape = (c: MeasuredBox) =>
  c.type === "line" || c.type === "rectangle" || c.type === "ellipse";

/** pdfme 以组件中心为旋转轴。换算轴对齐外接框，保留原生绘制坐标。 */
function bounds(box: MeasuredBox) {
  const { rotate = 0 } = box;
  if (typeof rotate !== "number" || !Number.isFinite(rotate)) return undefined;
  if (rotate % 180 === 0) return box;
  const radians = ((rotate % 360) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const width = box.width * cos + box.height * sin;
  const height = box.width * sin + box.height * cos;
  return {
    name: box.name,
    type: box.type,
    width,
    height,
    position: {
      x: box.position.x + (box.width - width) / 2,
      y: box.position.y + (box.height - height) / 2,
    },
  };
}

/** 设计时提示首处可能遮挡的组件，不改变 pdfme 的叠放顺序。 */
export function firstLayoutOverlap(pages: MeasuredBox[][]) {
  for (const [index, page] of pages.entries()) {
    const regions = page
      .filter((box) => !shape(box))
      .map(bounds)
      .filter((box) => box !== undefined);
    for (const [i, box] of regions.entries()) {
      const { x, y } = box.position;
      for (let j = 0; j < i; j++) {
        const prev = regions[j];
        if (
          prev &&
          x < prev.position.x + prev.width - tolerance &&
          prev.position.x < x + box.width - tolerance &&
          y < prev.position.y + prev.height - tolerance &&
          prev.position.y < y + box.height - tolerance
        )
          return { page: index + 1, names: [prev.name, box.name] };
      }
    }
  }
}

/** 以毫米核对可打印区域，组件之间允许重叠。 */
export function checkBoxes(boxes: MeasuredBox[], base: PrintTemplate["basePdf"]) {
  const [top, right, bottom, left] = base.padding;
  let highest = base.height - bottom;
  for (const component of boxes) {
    const box = bounds(component);
    if (!box) throw new Error(`${component.name}：旋转角度无效`);
    const { x, y } = box.position;
    if (
      ![x, y, box.width, box.height].every(Number.isFinite) ||
      x < left - tolerance ||
      y < top - tolerance ||
      x + box.width > base.width - right + tolerance ||
      y + box.height > base.height - bottom + tolerance
    )
      throw new Error(`${box.name}：超出可打印区域`);
    highest = Math.min(highest, y);
  }
  return highest;
}

/** 只在副本上调整底部边距，给每个物理页面保留相同的页尾区域。 */
export function planLayout(draft: PrintDraft): LayoutPlan {
  const issue = inspectDraft(draft)[0];
  if (issue) throw new Error(`${issue.component}：${issue.reason}`);
  const { template: body, paginationSettings: settings } = structuredClone(draft);
  const all = body.schemas.flat();
  const totals = all.filter((c) => settings.totals.names.includes(c.name));
  const signatures = all.filter((c) => settings.signatures.names.includes(c.name));
  const footer = [...totals, ...signatures];
  const paper = body.basePdf;
  if (settings.showPageNumber) paper.padding[2] += pageNumberHeight;
  for (const c of footer) {
    if (c.type === "table") throw new Error(`${c.name}：动态表格不能作为固定页尾`);
    if (c.type === "list") throw new Error(`${c.name}：动态列表不能作为固定页尾`);
    if (c.overflow === "expand") delete c.overflow;
  }
  const pageNumberTop = paper.height - paper.padding[2];
  const footerTop = checkBoxes(footer, paper);
  if (footerTop <= paper.padding[0]) throw new Error("页尾未给正文留出空间");
  paper.padding[2] = paper.height - footerTop;
  body.schemas = body.schemas.map((page, index) => {
    const components = page.filter((c) => !footer.includes(c));
    if (!components.length && !(body.schemas.length === 1 && paper.staticSchema?.length))
      throw new Error(`第 ${index + 1} 页缺少正文`);
    for (const c of components) {
      if (c.type === "table") c.repeatHead = c.showHead !== false && settings.repeatHead;
    }
    checkBoxes(components, paper);
    return components;
  });
  return { body, footerTop, pageNumberTop, totals, signatures, settings };
}

function labelTotals(totals: PrintComponent[]) {
  const labeled = structuredClone(totals);
  for (const c of labeled) {
    const key = c.type === "multiVariableText" ? "text" : "content";
    if (
      (c.readOnly || c.type === "multiVariableText") &&
      typeof c[key] === "string" &&
      /整单应收|应收合计|应收总额/.test(c[key])
    ) {
      c[key] = c[key].replace(/应收合计|应收总额/, "整单应收");
      return labeled;
    }
  }
  // 仅绑定数字而无独立标题时，通过只读引用给金额加上整单标识。
  const amount = labeled.find(
    (c) => c.type === "text" && !c.readOnly && c.name === "receivableAmount",
  );
  if (amount) {
    amount.readOnly = true;
    amount.name = "__wholeAmount";
    amount.content = "整单应收 {receivableAmount}";
    return labeled;
  }
  throw new Error("每页合计需包含整单应收标题或应收金额");
}

export type FooterPage = { pageNumber: number; pageCount: number; components: PrintComponent[] };
export function overlayPages(plan: LayoutPlan, pageCount: number): FooterPage[] {
  const { settings, body, signatures } = plan;
  const totals =
    settings.totals.mode === "every" && plan.totals.length ? labelTotals(plan.totals) : plan.totals;
  const {
    width,
    padding: [, right, , left],
  } = body.basePdf;
  const pages: FooterPage[] = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const components: PrintComponent[] = [];
    if (pageNumber === pageCount || settings.totals.mode === "every") components.push(...totals);
    if (pageNumber === pageCount || settings.signatures.mode === "every")
      components.push(...signatures);
    if (settings.showPageNumber)
      components.push({
        type: "text",
        readOnly: true,
        name: "__pageNumber",
        content: `第 ${pageNumber} 页 / 共 ${pageCount} 页`,
        alignment: "center",
        fontSize: 9,
        width: width - left - right,
        height: pageNumberHeight,
        position: { x: left, y: plan.pageNumberTop },
      });
    if (components.length) pages.push({ pageNumber, pageCount, components });
  }
  return pages;
}
