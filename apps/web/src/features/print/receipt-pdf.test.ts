import { readFileSync } from "node:fs";
import { pdf2img, pdf2size } from "@pdfme/converter";
import { basicLayout } from "@xpense/shared";
import { expect, it } from "vitest";
import { sample } from "./document-types/receipt/sample";
import { pages } from "./pagination";
import { receiptPdf } from "./receipt-pdf";

it.each([241, 58, 80])("实际 PDF 保持 %i mm 纸宽、中文明细分页及卷纸高度", async (width) => {
  const layout = { ...basicLayout, width, height: width === 241 ? 140 : null };
  const sheets = pages(layout, sample(15));
  const bytes = readFileSync(
    "node_modules/@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff",
  );
  const pdf = await receiptPdf(layout, sheets, Uint8Array.from(bytes).buffer);
  const sizes = await pdf2size(pdf);
  expect(sizes).toHaveLength(sheets.length);
  expect(sizes[0]?.width).toBeCloseTo(width, 0);
  expect(sizes[0]?.height).toBeCloseTo(layout.height ?? (sheets[0]?.used ?? 0) + 12, 0);
  const images = await pdf2img(pdf, { scale: 1 });
  expect(images[0]?.byteLength).toBeGreaterThan(3000);
}, 20000);
