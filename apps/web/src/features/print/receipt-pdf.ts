import fontUrl from "@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff?url";
import type { Schema, Template } from "@pdfme/common";
import { pdf2img } from "@pdfme/converter";
import { generate } from "@pdfme/generator";
import { line, text } from "@pdfme/schemas";
import type { PrintLayout } from "@xpense/shared";
import type { pages } from "./pagination";

let fontData: Promise<ArrayBuffer> | undefined;
export function loadFont() {
  fontData ??= fetch(fontUrl)
    .then((r) => {
      if (!r.ok) throw new Error("中文字体加载失败");
      return r.arrayBuffer();
    })
    .catch((error) => {
      fontData = undefined;
      throw error;
    });
  return fontData;
}
export const fontOptions = (data: ArrayBuffer) => ({
  NotoSansSC: { data, fallback: true, subset: true },
});
type Sheets = ReturnType<typeof pages>;
export async function receiptPdf(layout: PrintLayout, sheets: Sheets, font: ArrayBuffer) {
  const { width, margin } = layout;
  const area = width - 2 * margin;
  const height = layout.height ?? (sheets[0]?.used ?? 0) + margin * 2;
  const values: Record<string, string> = {};
  const template: Template = {
    basePdf: { width, height, padding: [0, 0, 0, 0] },
    schemas: sheets.map((sheet, p) => {
      let y = margin;
      const schemas: Schema[] = [];
      for (const block of sheet.blocks) {
        for (const c of block.cells) {
          const name = `cell_${p}_${schemas.length}`;
          values[name] = c.text;
          schemas.push({
            type: "text",
            name,
            content: "",
            fontName: "NotoSansSC",
            fontSize: c.size,
            lineHeight: 1.35,
            verticalAlignment: "middle",
            position: { x: margin + (area * c.x) / 100 + 0.7, y },
            width: (area * c.width) / 100 - 1.4,
            height: block.height,
          });
        }
        y += block.height;
        if (block.kind !== "field")
          schemas.push({
            type: "line",
            name: `rule_${p}_${schemas.length}`,
            readOnly: true,
            content: "",
            color: "#444444",
            position: { x: margin, y: y - 0.2 },
            width: area,
            height: 0.15,
          });
      }
      return schemas;
    }),
  };
  return generate({
    template,
    inputs: [values],
    plugins: { text, line },
    options: { font: fontOptions(font) },
  });
}
export async function renderSheets(layout: PrintLayout, sheets: Sheets) {
  const pdf = await receiptPdf(layout, sheets, await loadFont());
  const images = await pdf2img(pdf, { scale: 3 });
  if (images.length !== sheets.length) throw new Error("PDF 页数不一致，请检查模板");
  const urls = images.map((image) => URL.createObjectURL(new Blob([image], { type: "image/png" })));
  const dispose = () => {
    for (const url of urls) URL.revokeObjectURL(url);
  };
  try {
    await Promise.all(
      urls.map((url) => {
        const img = new Image();
        img.src = url;
        return img.decode();
      }),
    );
    return { urls, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
