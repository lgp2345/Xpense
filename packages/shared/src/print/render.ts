import { componentValue, listItems, valueTypes } from "./component-values.js";
import type { PrintData, PrintDraft } from "./contracts.js";
import { textRenderer } from "./expression-render.js";
import { toInputs } from "./inputs.js";
import { checkBoxes, type MeasuredBox, overlayPages, planLayout } from "./layout.js";
import { assertPageLimit, assertPrintLimits } from "./limits.js";
import { localizeReceipt } from "./receipt-layout.js";
import type { PrintRuntime, RenderJob } from "./runtime.js";
import { required } from "./table-columns.js";
import { type PrintComponent, stringArray } from "./template-guard.js";

const overflowMessage = "内容超出模板范围，请调整版式、开启自动分页或切换模板";

/** 逐段核对原生表格和列表拆分区间，首行、末行及中间段均不得丢失。 */
function verifyRows(job: RenderJob, pages: MeasuredBox[][]) {
  for (const c of job.template.schemas.flat()) {
    if (c.type !== "table" && c.type !== "list") continue;
    const value = c.readOnly ? String(c.content ?? "") : (job.inputs[0][c.name] ?? "");
    const count = c.type === "list" ? listItems(value).length : JSON.parse(value || "[]").length;
    if (!count) continue;
    let offset = 0;
    for (const box of pages.flat()) {
      if (box.name !== c.name) continue;
      const { start = 0, end = count } = box.__splitRange ?? {};
      if (start !== offset || end <= start || end > count)
        throw new Error(`${c.name}：单行或表头超出可打印区域`);
      offset = end;
    }
    if (offset !== count) throw new Error(`${c.name}：明细分页不完整`);
  }
}

function formattedValue(c: PrintComponent, value: string) {
  try {
    return componentValue(c, value);
  } catch (error) {
    throw Error(`${c.name}：${error instanceof Error ? error.message : "控件内容无效"}`);
  }
}

async function generateChecked(
  runtime: PrintRuntime,
  job: RenderJob,
  renderText: ReturnType<typeof textRenderer>,
  limit?: number,
) {
  // pdfme 的只读表达式会把 0.00 和前导零编号当作数字。只在排版副本中
  // 一次性替换白名单占位符，以普通输入交给原生插件，避免二次解析业务值。
  const raw = job.inputs[0];
  const formatted = { ...raw };
  for (const c of job.template.schemas.flat()) {
    const placeholder =
      c.readOnly &&
      (c.type === "text" || c.type === "qrcode") &&
      typeof c.content === "string" &&
      c.content.includes("{");
    if (!placeholder && !valueTypes.has(c.type)) continue;
    const value =
      placeholder && c.type === "text"
        ? renderText(c)
        : c.readOnly
          ? String(c.content ?? "").replace(
              /\{([A-Za-z][A-Za-z0-9_]*)\}/g,
              (_, key: string) => raw[key] ?? "—",
            )
          : (raw[c.name] ?? "");
    formatted[c.name] = formattedValue(c, value);
    c.readOnly = false;
  }
  job = { ...job, inputs: [formatted] };
  // pdfme 的重复表头算法提前 0.5 mm 预留续页表头，恰满时会误拆页。
  // 先测量不重复的布局，仅当实际发生分页时才启动重复表头策略。
  const repeating = job.template.schemas.flat().filter((c) => c.type === "table" && c.repeatHead);
  for (const c of repeating) c.repeatHead = false;
  let pages = await runtime.layout(job);
  if (repeating.length && pages.length > job.template.schemas.length) {
    for (const c of repeating) c.repeatHead = true;
    pages = await runtime.layout(job);
  }
  assertPageLimit(pages.length);
  if (job.template.backgroundPdf && pages.length !== job.template.schemas.length)
    throw Error("PDF 底图页数固定，请缩减内容或调整版式");
  if (limit !== undefined && pages.length > limit) throw new Error(overflowMessage);
  for (const page of pages) {
    if (!page.length && !job.template.basePdf.staticSchema?.length)
      throw new Error("排版产生空白页，请调整组件位置");
    checkBoxes(page, job.template.basePdf);
  }
  verifyRows(job, pages);
  const bytes = await runtime.generate(job);
  const count = await runtime.pageCount(bytes);
  if (count !== pages.length) throw new Error("实际页数与排版不一致，请调整版式");
  return { bytes, count };
}

function prepareStaticSchema(
  components: PrintComponent[],
  data: PrintData,
  input: Record<string, string>,
  renderText: ReturnType<typeof textRenderer>,
) {
  // 业务值按原字符串替换一次；仅将物理页码交给 pdfme 求值。
  for (const c of components) {
    // 静态表格和列表逐页复用设计内容，不取正文业务明细。
    if (c.type === "table" || c.type === "list") c.readOnly = false;
    if (c.type === "multiVariableText" && typeof c.text === "string" && stringArray(c.variables)) {
      if (!c.variables.some((code) => code === "currentPage" || code === "totalPages")) {
        c.content = JSON.stringify(
          Object.fromEntries(c.variables.map((code) => [code, required(data.values, code)])),
        );
        continue;
      }
      // 多变量插件不解析物理页码，按同样的文本样式交给原生只读文本绘制。
      c.type = "text";
      c.content = c.text;
      c.readOnly = true;
    }
    if (valueTypes.has(c.type) && !c.readOnly) {
      c.content = formattedValue(c, String(c.content ?? ""));
      continue;
    }
    if (
      !c.readOnly ||
      (c.type !== "text" && c.type !== "qrcode" && !valueTypes.has(c.type)) ||
      typeof c.content !== "string"
    )
      continue;
    const paged = /\{\s*(currentPage|totalPages)\s*\}/.test(c.content);
    const escapeValue = (value: string) => {
      if (!paged || !value.includes("{")) return value;
      input.__literalBrace = "{";
      return value.replaceAll("{", "{__literalBrace}");
    };
    c.content =
      c.type === "text"
        ? renderText(c, escapeValue)
        : c.content.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (token, code: string) =>
            code === "currentPage" || code === "totalPages"
              ? token
              : escapeValue(required(data.values, code)),
          );
    if (!paged && valueTypes.has(c.type)) c.content = formattedValue(c, c.content);
    c.readOnly = paged;
  }
}

/** 正文由原生插件拆页，页数确定后在相同纸型上单独绘制透明页尾。 */
export async function renderDocument(runtime: PrintRuntime, draft: PrintDraft, data: PrintData) {
  assertPrintLimits({ draft, data });
  const plan = planLayout(draft);
  const inputs = toInputs(draft, data);
  localizeReceipt(
    [...plan.body.schemas.flat(), ...plan.totals, ...plan.signatures],
    draft.fieldBindings,
    data.values.currencyCode,
  );

  const renderText = textRenderer(draft, data, inputs[0]);
  prepareStaticSchema(plan.body.basePdf.staticSchema ?? [], data, inputs[0], renderText);

  const limit = plan.settings.overflow === "limit" ? draft.template.schemas.length : undefined;
  const body = await generateChecked(runtime, { template: plan.body, inputs }, renderText, limit);
  const pages = overlayPages(plan, body.count);
  if (!pages.length) return body.bytes;
  const footerPaper = structuredClone(draft.template.basePdf);
  delete footerPaper.staticSchema;
  const layer = await generateChecked(
    runtime,
    {
      template: {
        basePdf: footerPaper,
        schemas: pages.map((p) => p.components),
      },
      inputs,
    },
    renderText,
    pages.length,
  );
  return runtime.overlay(
    body.bytes,
    pages.map((p) => ({ ...p, layer: layer.bytes })),
  );
}
