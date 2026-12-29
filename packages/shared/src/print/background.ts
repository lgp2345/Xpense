import type { PrintTemplate } from "./contracts.js";

type Page = {
  getRotation(): { angle: number };
  getMediaBox(): { x: number; y: number; width: number; height: number };
  getCropBox(): { x: number; y: number; width: number; height: number };
};
type PdfReader = { load(data: string): Promise<{ getPages(): Page[]; isEncrypted: boolean }> };

/** PDF 底图与画布逐页对应。两个运行端共用同一套毫米换算与页面限制。 */
export async function readBackground(reader: PdfReader, data: string, count: number) {
  if (data.length > 1048576) throw Error("含 PDF 底图的打印模板不能超过 1 MiB");
  if (!/^data:application\/pdf;base64,JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(data))
    throw Error("请提供有效的 Base64 PDF 底图");
  let pages: Page[];
  try {
    const doc = await reader.load(data);
    if (doc.isEncrypted) throw Error();
    pages = doc.getPages();
  } catch {
    throw Error("无法读取 PDF 底图，请检查文件是否损坏或加密");
  }
  const first = pages[0];
  if (!first || pages.length !== count || count > 30)
    throw Error("PDF 页数必须与模板页数一致，且不超过 30 页");
  const { width, height } = first.getMediaBox();
  if (!(width > 0 && height > 0 && width <= 14400 && height <= 14400))
    throw Error("PDF 纸张尺寸无效");
  for (const page of pages) {
    const media = page.getMediaBox(),
      crop = page.getCropBox();
    if (
      page.getRotation().angle !== 0 ||
      [media, crop].some(
        (box) => box.x !== 0 || box.y !== 0 || box.width !== width || box.height !== height,
      )
    )
      throw Error("请使用同尺寸、未旋转且未裁切的 PDF 底图");
  }
  const mm = (points: number) => Math.round(((points * 25.4) / 72) * 1000) / 1000;
  return { width: mm(width), height: mm(height) };
}

export async function verifyBackground(reader: PdfReader, template: PrintTemplate) {
  if (!template.backgroundPdf) return;
  const size = await readBackground(reader, template.backgroundPdf, template.schemas.length);
  if (size.width !== template.basePdf.width || size.height !== template.basePdf.height)
    throw Error("画布尺寸与 PDF 底图不一致");
}

/** 仅在 pdfme 边界还原底图字符串，内部保留纸张尺寸供排版与页尾校验使用。 */
export function pdfmeTemplate(template: PrintTemplate) {
  return template.backgroundPdf
    ? { basePdf: template.backgroundPdf, schemas: template.schemas }
    : template;
}
