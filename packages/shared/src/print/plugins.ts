import { printPluginNames } from "./template-guard.js";

/** 两端使用与模板校验一致的注册名，二维码由 barcodes 提供。 */
export const printPlugins = printPluginNames;

type NativePlugins = Record<Exclude<(typeof printPlugins)[number], "qrcode">, unknown> & {
  barcodes: { qrcode: unknown };
};
export function selectPrintPlugins<T extends NativePlugins>(schemas: T) {
  return {
    text: schemas.text,
    multiVariableText: schemas.multiVariableText,
    table: schemas.table,
    image: schemas.image,
    qrcode: schemas.barcodes.qrcode,
    line: schemas.line,
    rectangle: schemas.rectangle,
  } as Pick<T, Exclude<(typeof printPlugins)[number], "qrcode">> & {
    qrcode: T["barcodes"]["qrcode"];
  };
}
