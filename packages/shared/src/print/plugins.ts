/** 以 Playground 的顺序和工具提示展示，模板仍按原生 type 保存。 */
export const printPluginLabels = {
  text: "Text",
  multiVariableText: "Multi-Variable Text",
  table: "Table",
  list: "List",
  line: "Line",
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  image: "Image",
  svg: "SVG",
  signature: "Signature",
  qrcode: "QR",
  dateTime: "DateTime",
  date: "Date",
  time: "Time",
  select: "Select",
  checkbox: "Checkbox",
  radioGroup: "RadioGroup",
  circleMark: "Circle Mark",
  ean13: "EAN13",
  code128: "Code128",
} as const;
type PluginName = keyof typeof printPluginLabels;
type Barcode = "qrcode" | "ean13" | "code128";
type Component = Exclude<PluginName, Barcode>;
export const printPluginNames = Object.keys(printPluginLabels) as PluginName[];
export const printPlugins = printPluginNames;
export const staticPluginNames = printPluginNames;
type NativePlugins = Record<Component, unknown> & { barcodes: Record<Barcode, unknown> };

/** 设计器、模拟预览与服务端生成器使用同一清单，条码由 barcodes 子模块提供。 */
export function selectPrintPlugins<T extends NativePlugins>(schemas: T) {
  return Object.fromEntries(
    printPluginNames.map((type) => [
      type,
      type === "qrcode" || type === "ean13" || type === "code128"
        ? schemas.barcodes[type]
        : schemas[type],
    ]),
  ) as Pick<T, Component> & Pick<T["barcodes"], Barcode>;
}
