import type { DesignerProps } from "@pdfme/common";
import {
  checkedMeasurement,
  glyphChecker,
  type PrintRuntime,
  pdfmeTemplate,
  printFontName,
  printPluginLabels,
  printPluginNames,
  selectPrintPlugins,
  verifyBackground,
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

function designerTable(
  host: HTMLElement,
  table: typeof import("@pdfme/schemas").table,
): typeof table {
  return {
    ...table,
    ui(props) {
      const { mode, rootElement, stopEditing } = props;
      if (mode === "designer" && stopEditing) {
        // pdfme 6.2.8 会在属性更新后重新聚焦上次编辑的单元格。切到属性栏时只退出编辑，保留选中。
        const sidebar = host.querySelector(".pdfme-designer-right-sidebar");
        sidebar?.addEventListener("focusin", stopEditing);
        rootElement.addEventListener(
          "beforeRemove",
          () => sidebar?.removeEventListener("focusin", stopEditing),
          { once: true },
        );
      }
      return table.ui(props);
    },
  };
}

export async function loadDesigner() {
  const [{ Designer }, schemas, data] = await Promise.all([
    import("@pdfme/ui"),
    import("@pdfme/schemas"),
    loadFont(),
  ]);
  const font = { [printFontName]: { data, fallback: true, subset: true } };
  const all = selectPrintPlugins(schemas);
  const plugins = Object.fromEntries(
    printPluginNames.map((type) => [printPluginLabels[type], all[type]]),
  );
  return (props: Pick<DesignerProps, "domContainer" | "template">) =>
    new Designer({
      ...props,
      plugins: {
        ...plugins,
        [printPluginLabels.table]: designerTable(props.domContainer, all.table),
      },
      options: { font, lang: "zh", sidebarOpen: false },
    });
}
