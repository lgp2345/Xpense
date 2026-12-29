import { componentValue, fixedRows, listItems, valueTypes } from "./component-values.js";
import {
  type BindingIssue,
  type PrintDraft,
  type PrintTemplate,
  printTemplateSchema,
} from "./contracts.js";
import { expressions } from "./expression.js";
import { printPluginNames } from "./plugins.js";
import { isInlineSvg } from "./svg.js";
export type PrintComponent = PrintTemplate["schemas"][number][number];
export const printFontName = "NotoSansCJKsc-Regular";
const allowed = new Set<string>(printPluginNames);
const reserved = new Set(["__proto__", "prototype", "constructor"]);
const unsafe =
  /(?:https?|javascript|file|vbscript|data)\s*:|(?:^|\s)(?:\/|\.\.\/|[a-z]:\\)\S|<\s*\/?(?:script|iframe|svg|object)\b|\bon\w+\s*=|\b(?:eval|Function)\s*\(/i;
function unsafeTree(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([key, item]) =>
      reserved.has(key) ||
      (/^on[a-z]/i.test(key) && typeof item === "string") ||
      (key === "fontName" && item !== printFontName) ||
      (typeof item === "string" && unsafe.test(item)) ||
      unsafeTree(item),
  );
}
/** 校验 PNG 块边界、首块尺寸、图像数据和结束块，不在共享层解压像素。 */
function validPng(bytes: DataView) {
  if (
    bytes.byteLength < 45 ||
    bytes.getUint32(0) !== 0x89504e47 ||
    bytes.getUint32(4) !== 0x0d0a1a0a
  )
    return false;
  let hasData = false;
  for (let i = 8; i + 12 <= bytes.byteLength; ) {
    const length = bytes.getUint32(i);
    const type = bytes.getUint32(i + 4);
    if (i + 12 + length > bytes.byteLength) return false;
    if (i === 8) {
      if (
        type !== 0x49484452 ||
        length !== 13 ||
        !bytes.getUint32(i + 8) ||
        !bytes.getUint32(i + 12) ||
        bytes.getUint32(i + 8) * bytes.getUint32(i + 12) > 4000000
      )
        return false;
    } else if (type === 0x49444154 && length > 0) hasData = true;
    else if (type === 0x49454e44)
      return (
        hasData &&
        length === 0 &&
        i + 12 === bytes.byteLength &&
        bytes.getUint32(i + 8) === 0xae426082
      );
    i += 12 + length;
  }
  return false;
}
/** JPEG 必须有有效的帧尺寸、扫描数据及结束标记。 */
function validJpeg(bytes: DataView) {
  const end = bytes.byteLength - 2;
  if (end < 4 || bytes.getUint16(0) !== 0xffd8 || bytes.getUint16(end) !== 0xffd9) return false;
  let frame = false;
  for (let i = 2; i + 4 <= end; ) {
    if (bytes.getUint8(i) !== 0xff) return false;
    const marker = bytes.getUint8(i + 1);
    const length = bytes.getUint16(i + 2);
    if (length < 2 || i + 2 + length > end) return false;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (
        length < 11 ||
        !bytes.getUint16(i + 5) ||
        !bytes.getUint16(i + 7) ||
        bytes.getUint16(i + 5) * bytes.getUint16(i + 7) > 4000000
      )
        return false;
      frame = true;
    }
    if (marker === 0xda) return frame && length >= 8 && i + 2 + length < end;
    i += 2 + length;
  }
  return false;
}
function embedded(value: unknown) {
  if (typeof value !== "string") return false;
  const match = /^data:image\/(png|jpeg);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  const encoded = match?.[2];
  if (!encoded || encoded.length % 4 !== 0) return false;
  const bytes = new DataView(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer);
  return match?.[1] === "png" ? validPng(bytes) : validJpeg(bytes);
}
export function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}
export function references(content: string) {
  return [...content.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map((match) => match[1] ?? "");
}
function invalidExpression(content: unknown) {
  return (
    typeof content !== "string" || /[{}]/.test(content.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g, ""))
  );
}
function componentFailure(c: PrintComponent, fixed = false) {
  const { name, type, content, ...props } = c;
  if (!name.trim() || reserved.has(name) || unsafe.test(name)) return "组件名称无效";
  if (!allowed.has(type)) return "不支持此组件";
  if (
    c.position.x < 0 ||
    c.position.y < 0 ||
    (type !== "line" && (!c.width || !c.height)) ||
    (!c.width && !c.height)
  )
    return "组件位置或尺寸无效";
  if ("__splitRange" in c || "__isSplit" in c) return "不能指定渲染分页区间";
  if (content !== undefined && typeof content !== "string") return "组件内容必须为字符串";
  if (unsafeTree(props)) return "禁止脚本、外部资源、危险键或未注册字体";
  if (
    (type === "line" || type === "rectangle" || type === "ellipse") &&
    typeof content === "string" &&
    /[{}]/.test(content)
  )
    return "图形不支持表达式";

  if (c.readOnly !== undefined && typeof c.readOnly !== "boolean") return "只读设置无效";
  if (type === "svg") return isInlineSvg(content) ? undefined : "仅允许安全的内联 SVG 图形";
  if (type === "signature" && !content) return;
  if (type === "image" || type === "signature")
    return embedded(content) ? undefined : "仅允许内嵌 PNG 或 JPEG 图片，单图最多 400 万像素";
  // 二维码编码的是文本，不会请求其中的网址。
  if (
    typeof content === "string" &&
    unsafe.test(type === "qrcode" ? content.replace(/^https?:\/\//i, "") : content)
  )
    return "不允许引用脚本或外部资源";
  if (type === "select" && (!stringArray(c.options) || !c.options.length))
    return "下拉选项不能为空";
  if (type === "radioGroup" && (typeof c.group !== "string" || !c.group.trim()))
    return "单选组件需要分组";
  if (type === "list") {
    try {
      listItems(content ?? "");
    } catch {
      return "列表需要逐行文字或字符串数组";
    }
  }
  if (valueTypes.has(type) && !(c.readOnly && references(content ?? "").length)) {
    try {
      componentValue(c, content ?? "");
    } catch (e) {
      return e instanceof Error ? e.message : "控件内容无效";
    }
  }
  if (type === "table") {
    if (!stringArray(c.head) || !c.head.length || c.head.some((h) => /[{}]/.test(h)))
      return "表头必须为固定文本";
    if (fixed) {
      try {
        fixedRows(content ?? "", c.head.length);
      } catch {
        return "静态表格需要与表头列数相同的固定行";
      }
    } else if (c.readOnly) return "明细表格必须可绑定";
  } else if (type === "multiVariableText") {
    if (
      !stringArray(c.variables) ||
      invalidExpression(typeof c.text === "string" ? c.text.replaceAll("{}", "") : c.text) ||
      c.readOnly
    )
      return "多变量声明或内容无效";
  } else if (type === "text" && c.readOnly) {
    try {
      expressions(content ?? "");
    } catch (e) {
      return e instanceof Error ? e.message : "公式无效";
    }
  } else if (c.readOnly && invalidExpression(content ?? "")) return "只允许使用字段占位符";
  return undefined;
}
/** 结构错误在停用保存时同样不可放行。 */
export function guardTemplate(d: PrintDraft): BindingIssue[] {
  const issues: BindingIssue[] = [];
  const names = new Set<string>();
  if (!printTemplateSchema.safeParse(d.template).success)
    return [{ kind: "fatal", component: "template", reason: "底稿或组件结构不合法" }];
  if (d.template.backgroundPdf && d.template.basePdf.staticSchema?.length)
    issues.push({ kind: "fatal", component: "basePdf", reason: "PDF 底图不支持叠加静态层" });
  const {
    width,
    height,
    padding: [top, right, bottom, left],
  } = d.template.basePdf;
  if (
    top + bottom >= height ||
    left + right >= width ||
    unsafeTree(d.fieldBindings) ||
    unsafeTree(d.paginationSettings)
  )
    issues.push({ kind: "fatal", component: "template", reason: "边距或配置无效" });
  for (const c of d.template.schemas.flat()) {
    const reason = names.has(c.name) ? "组件名称重复" : componentFailure(c);
    if (reason) issues.push({ kind: "fatal", component: c.name, reason });
    names.add(c.name);
  }
  for (const c of d.template.basePdf.staticSchema ?? []) {
    let reason = names.has(c.name) ? "组件名称重复" : componentFailure(c, true);
    if (
      !reason &&
      (c.position.x + c.width > width + 0.01 || c.position.y + c.height > height + 0.01)
    )
      reason = "静态组件超出纸张范围";
    if (reason) issues.push({ kind: "fatal", component: c.name, reason });
    names.add(c.name);
  }
  return issues;
}
