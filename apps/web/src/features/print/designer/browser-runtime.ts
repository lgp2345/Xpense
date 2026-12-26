import type { DesignerProps } from "@pdfme/common";
import { glyphChecker, type PrintRuntime, printFontName, selectPrintPlugins } from "@xpense/shared";

async function loadFont() {
  const { default: url } = await import("@xpense/shared/print/font.otf?url");
  const response = await fetch(url);
  if (!response.ok) throw new Error("打印字体加载失败");
  return response.arrayBuffer();
}

export async function loadBrowserRuntime(): Promise<PrintRuntime> {
  const [{ generate }, { PDFDocument }, schemas, data] = await Promise.all([
    import("@pdfme/generator"),
    import("@pdfme/pdf-lib"),
    import("@pdfme/schemas"),
    loadFont(),
  ]);
  const font = { [printFontName]: { data, fallback: true, subset: true } };
  const plugins = selectPrintPlugins(schemas);
  return {
    missingGlyphs: glyphChecker(data),
    generate: (job) => generate({ ...job, plugins, options: { font } }),
    pageCount: async (pdf) => (await PDFDocument.load(pdf)).getPageCount(),
  };
}

export async function loadDesigner() {
  const [{ Designer }, schemas, data] = await Promise.all([
    import("@pdfme/ui"),
    import("@pdfme/schemas"),
    loadFont(),
  ]);
  const font = { [printFontName]: { data, fallback: true, subset: true } };
  return (props: Pick<DesignerProps, "domContainer" | "template">) =>
    new Designer({ ...props, plugins: selectPrintPlugins(schemas), options: { font, lang: "zh" } });
}
