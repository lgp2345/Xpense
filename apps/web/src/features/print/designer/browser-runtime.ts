import type { DesignerProps } from "@pdfme/common";
import {
  checkedMeasurement,
  glyphChecker,
  type PrintRuntime,
  printFontName,
  selectPrintPlugins,
  staticPluginNames,
} from "@xpense/shared";

async function loadFont() {
  const { default: url } = await import("@xpense/shared/print/font.otf?url");
  const response = await fetch(url);
  if (!response.ok) throw new Error("打印字体加载失败");
  return response.arrayBuffer();
}

export async function loadBrowserRuntime(): Promise<PrintRuntime> {
  const [
    { generate },
    { PDFDocument },
    schemas,
    data,
    { getDynamicTemplate },
    { getDynamicLayoutForSchema },
    { overlay },
  ] = await Promise.all([
    import("@pdfme/generator"),
    import("@pdfme/pdf-lib"),
    import("@pdfme/schemas"),
    loadFont(),
    import("@pdfme/common"),
    import("@pdfme/schemas/dynamicLayout"),
    import("./browser-overlay"),
  ]);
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
    generate: (job) => generate({ ...job, plugins, options: { font } }),
    pageCount: async (pdf) => (await PDFDocument.load(pdf)).getPageCount(),
  };
}

export async function loadDesigner(staticLayer = false) {
  const [{ Designer }, schemas, data] = await Promise.all([
    import("@pdfme/ui"),
    import("@pdfme/schemas"),
    loadFont(),
  ]);
  const font = { [printFontName]: { data, fallback: true, subset: true } };
  const all = selectPrintPlugins(schemas);
  const plugins = staticLayer
    ? Object.fromEntries(staticPluginNames.map((type) => [type, all[type]]))
    : all;
  return (props: Pick<DesignerProps, "domContainer" | "template">) =>
    new Designer({
      ...props,
      plugins,
      options: { font, lang: "zh", sidebarOpen: false },
    });
}
