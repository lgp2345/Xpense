import { readFile } from "node:fs/promises";
import { generate } from "@pdfme/generator";
import { PDFDocument } from "@pdfme/pdf-lib";
import * as schemas from "@pdfme/schemas";
import { glyphChecker, type PrintRuntime, printFontName, selectPrintPlugins } from "@xpense/shared";

export async function loadNodeRuntime(): Promise<PrintRuntime> {
  const bytes = await readFile(new URL(import.meta.resolve("@xpense/shared/print/font.otf")));
  const data = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const font = { [printFontName]: { data, fallback: true, subset: true } };
  const plugins = selectPrintPlugins(schemas);
  return {
    missingGlyphs: glyphChecker(data),
    generate: (job) => generate({ ...job, plugins, options: { font } }),
    pageCount: async (pdf) => (await PDFDocument.load(pdf)).getPageCount(),
  };
}
