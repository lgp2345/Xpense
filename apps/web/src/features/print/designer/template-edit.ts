import {
  assertTemplateLimits,
  inspectDraft,
  type PrintDraft,
  type PrintTemplate,
  pdfmeTemplate,
  printTemplateSchema,
  readBackground,
} from "@xpense/shared";
import { reconcileDraft } from "./table-mappings";

function validateLayout(draft: PrintDraft) {
  assertTemplateLimits(draft);
  const issue = inspectDraft(draft).find((item) => item.kind === "fatal");
  if (issue) throw Error(`${issue.component}：${issue.reason}`);
}

export class MissingBackground extends Error {
  constructor() {
    super("模板仅包含底图引用，请补充 PDF 或选择空白画布");
  }
}

async function fileData(file: File) {
  if (file.size > 786432) throw Error("PDF 太大，编码后的完整模板不能超过 1 MiB");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("读取文件失败，请重新选择 PDF"));
    reader.onload = () =>
      resolve(`data:application/pdf;base64,${String(reader.result).split(",")[1]}`);
    reader.readAsDataURL(file);
  });
}

/** 仅消费官网版式元数据，业务设置仍由当前草稿管理。 */
export async function applyTemplateJson(
  draft: PrintDraft,
  source: string,
  choice?: File | "blank",
) {
  const raw: unknown = JSON.parse(source);
  if (raw && typeof raw === "object") {
    if ("pdfmeVersion" in raw && typeof raw.pdfmeVersion === "string")
      Reflect.deleteProperty(raw, "pdfmeVersion");
    if (
      "columns" in raw &&
      Array.isArray(raw.columns) &&
      raw.columns.every((v) => typeof v === "string")
    )
      Reflect.deleteProperty(raw, "columns");
    if ("backgroundPdf" in raw) throw Error("请通过 basePdf 指定 PDF 底图");
    if ("basePdf" in raw && typeof raw.basePdf === "string") {
      const ref = /^__PDFME_ASSET__:[\w.-]+$/.test(raw.basePdf);
      if (ref && !choice) throw new MissingBackground();
      if (ref && choice === "blank")
        raw.basePdf = { width: 210, height: 297, padding: [0, 0, 0, 0] };
      else {
        let data = ref && choice && choice !== "blank" ? await fileData(choice) : raw.basePdf;
        if (data.startsWith("JVBERi0")) data = `data:application/pdf;base64,${data}`;
        const { PDFDocument } = await import("@pdfme/pdf-lib");
        const size = await readBackground(
          PDFDocument,
          data,
          "schemas" in raw && Array.isArray(raw.schemas) ? raw.schemas.length : 0,
        );
        raw.basePdf = { ...size, padding: [0, 0, 0, 0] };
        Object.assign(raw, { backgroundPdf: data });
      }
    }
  }
  const parsed = printTemplateSchema.safeParse(raw);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path.join(".");
    throw Error(path ? `${path} 的结构或数值无效` : "模板只能包含 basePdf 和 schemas");
  }
  const next = { ...draft, template: parsed.data };
  validateLayout(next);
  const { checkTemplate } = await import("@pdfme/common");
  try {
    checkTemplate(pdfmeTemplate(next.template));
  } catch {
    throw Error("组件属性不符合 pdfme 模板格式，请检查旋转角度、透明度和必填设置");
  }
  return reconcileDraft(draft, next);
}

/** 用独立的单页画布编辑静态层，允许在正文边距内放置页眉和页脚。 */
export function staticCanvas(draft: PrintDraft): PrintDraft {
  const { width, height, staticSchema = [] } = draft.template.basePdf;
  return {
    ...draft,
    template: {
      basePdf: { width, height, padding: [0, 0, 0, 0] },
      schemas: [structuredClone(staticSchema)],
    },
    fieldBindings: { tables: {} },
  };
}

export function applyStaticSchema(draft: PrintDraft, canvas: PrintTemplate) {
  const [components] = canvas.schemas;
  if (!components || canvas.schemas.length !== 1) throw Error("静态层只能有一页，请删除多余页面");
  const basePdf = { ...draft.template.basePdf };
  if (components.length) {
    // 两张画布各自从「字段1」开始编号，给静态层新建的默认名称加前缀。
    const existing = new Set(basePdf.staticSchema?.map((c) => c.name));
    basePdf.staticSchema = components.map((c) => {
      const component = { ...c };
      if (!existing.has(c.name) && /^字段\d+$/.test(c.name)) component.name = `静态${c.name}`;
      if (
        ["text", "qrcode", "code128", "ean13"].includes(c.type) &&
        typeof c.content === "string" &&
        c.content.includes("{")
      )
        component.readOnly = true;
      return component;
    });
  } else delete basePdf.staticSchema;
  const next = { ...draft, template: { ...draft.template, basePdf } };
  validateLayout(next);
  return next;
}
