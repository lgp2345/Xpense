import { PDFDocument } from "@pdfme/pdf-lib";
import type { OverlayPage } from "@xpense/shared";

/** 各页共享同一份透明图层 PDF，按物理页序嵌入，避免重复解析。 */
export async function overlay(body: Uint8Array, pages: OverlayPage[]) {
  const first = pages[0];
  if (!first) return body;
  const doc = await PDFDocument.load(body);
  const layers = await doc.embedPdf(
    first.layer,
    pages.map((_, index) => index),
  );
  for (const [i, layer] of layers.entries()) {
    const page = pages[i];
    if (!page) throw new Error("页尾索引无效");
    doc.getPage(page.pageNumber - 1).drawPage(layer);
  }
  return doc.save();
}
