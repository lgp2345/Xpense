import type { PrintData, PrintDraft } from "./contracts.js";
import { sampleFor } from "./samples.js";
import { standardTemplates } from "./standard-templates.js";
export type RenderCase = {
  kind: "normal" | "full" | "wrap" | "empty" | "zero";
  draft: PrintDraft;
  data: PrintData;
  rows: string[];
  heights: number[];
  widths: number[];
  amountX: number;
};
/** 固定样单的回归基准。满页行数仅用于这两张纸样，不参与实际排版。 */
export function renderCases(): RenderCase[] {
  const result: RenderCase[] = [];
  for (const { draft } of standardTemplates()) {
    const deposit = draft.sceneCode === "rental.bill.deposit";
    const source = deposit ? "depositItems" : "feeItems";
    for (const kind of ["normal", "full", "wrap", "empty", "zero"] as const) {
      const many = kind === "full" || kind === "wrap";
      const data = sampleFor(draft.sceneCode, many ? "multi" : kind);
      if (many) {
        const rows = (data.tables[source] ?? []).slice(0, 8);
        if (rows.length !== 8) throw Error("样单缺少满页明细");
        if (kind === "wrap" && rows[7]) rows[7].note = "本期水电费及公共服务费".repeat(6);
        for (const key of ["feeItems", deposit ? "depositItems" : "extraFeeItems"])
          data.tables[key] = rows;
        data.values[deposit ? "depositTotal" : "extraFeeTotal"] = "8.00";
        data.values.receivableAmount = data.values.outstandingAmount = "8.00";
        data.values.receivableAmountUpper = data.values.outstandingAmountUpper = "捌元整";
      }
      const rows = (data.tables[source] ?? []).map((r) => r.feeName ?? "");
      result.push({
        kind,
        draft: structuredClone(draft),
        data,
        rows: rows.length ? rows : ["暂无费用"],
        heights:
          kind === "wrap"
            ? [61.2576, deposit ? 27.486 : 35.6004]
            : [many ? 68.9148 : kind === "normal" && !deposit ? 38.286 : 15.3144],
        widths: deposit ? [10, 36, 21, 33] : [17, 12, 12, 10, 12, 15, 22],
        amountX: deposit ? 111.26 : 150.53,
      });
    }
  }
  return result;
}
