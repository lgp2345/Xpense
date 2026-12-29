import { readFile } from "node:fs/promises";
import { getDynamicTemplate } from "@pdfme/common";
import { generate } from "@pdfme/generator";
import { PDFDocument } from "@pdfme/pdf-lib";
import * as schemas from "@pdfme/schemas";
import { getDynamicLayoutForSchema } from "@pdfme/schemas/dynamicLayout";
import {
  checkedMeasurement,
  glyphChecker,
  type PrintRuntime,
  pdfmeTemplate,
  printFontName,
  selectPrintPlugins,
  verifyBackground,
} from "@xpense/shared";
import { overlay } from "./node-overlay.js";

export async function loadNodeRuntime(): Promise<PrintRuntime> {
  const bytes = await readFile(new URL(import.meta.resolve("@xpense/shared/print/font.otf")));
  const data = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const font = { [printFontName]: { data, fallback: true, subset: true } };
  const plugins = selectPrintPlugins(schemas);
  return {
    layout: async ({ template, inputs }) =>
      (
        await getDynamicTemplate({
          template,
          input: inputs[0],
          options: { font },
          _cache: new Map(),
          getDynamicHeights: checkedMeasurement(getDynamicLayoutForSchema),
        })
      ).schemas,
    overlay,
    missingGlyphs: glyphChecker(data),
    generate: async (job) => {
      await verifyBackground(PDFDocument, job.template);
      return generate({
        ...job,
        template: pdfmeTemplate(job.template),
        plugins,
        options: { font },
      });
    },
    pageCount: async (pdf) => (await PDFDocument.load(pdf)).getPageCount(),
  };
}
