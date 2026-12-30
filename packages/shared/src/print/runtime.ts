import type { PrintTemplate } from "./contracts.js";
import type { FooterPage, MeasuredBox } from "./layout.js";
export type OverlayPage = FooterPage & { layer: Uint8Array };

export type RenderJob = { template: PrintTemplate; inputs: [Record<string, string>] };
export type PrintRuntime = {
  layout(job: RenderJob): Promise<MeasuredBox[][]>;
  overlay(body: Uint8Array, pages: OverlayPage[]): Promise<Uint8Array>;
  generate(job: RenderJob): Promise<Uint8Array>;
  pageCount(pdf: Uint8Array): Promise<number>;
  missingGlyphs(text: string): string[];
};

/** 只读取随应用分发的 Noto CJK OTF 中的 Unicode format 12 映射。 */
export function glyphChecker(font: ArrayBuffer) {
  const view = new DataView(font);
  const uint = (offset: number) => view.getUint32(offset);
  let cmap = 0;
  for (let i = 0; i < view.getUint16(4); i++) {
    const start = 12 + 16 * i;
    if (uint(start) === 0x636d6170) {
      cmap = uint(start + 8);
      break;
    }
  }
  if (!cmap) throw new Error("打印字体缺少字符映射");
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const sub = cmap + uint(cmap + 8 + i * 8);
    if (view.getUint16(sub) !== 12) continue;
    const count = uint(sub + 12);
    function supported(code: number) {
      let low = 0;
      let high = count - 1;
      while (low <= high) {
        const mid = (low + high) >>> 1;
        const group = sub + 16 + mid * 12;
        if (code < uint(group)) high = mid - 1;
        else if (code > uint(group + 4)) low = mid + 1;
        else return uint(group + 8) + code - uint(group) > 0;
      }
      return false;
    }
    return (text: string) =>
      [...new Set(text)].filter(
        (char) => !/[\r\n\t]/u.test(char) && !supported(char.codePointAt(0) ?? 0),
      );
  }
  throw new Error("打印字体缺少 Unicode 全字符映射");
}
