import type { PrintDraft } from "./contracts.js";
import { receiptLayout } from "./receipt-layout.js";
import { sceneCodes } from "./scenes.js";

export type SeedTemplate = { id: string; draft: PrintDraft };
export function standardTemplates(): readonly SeedTemplate[] {
  return sceneCodes.map((sceneCode) => {
    const deposit = sceneCode === "rental.bill.deposit";
    return {
      id: deposit ? "632803c7-3fce-43be-886b-0ad82eb7d302" : "632803c7-3fce-43be-886b-0ad82eb7d301",
      draft: {
        name: deposit ? "标准押金收款单" : "标准账单收款单",
        sceneCode,
        enabled: true,
        isDefault: true,
        remark: null,
        sortOrder: deposit ? 20 : 10,
        ...receiptLayout(deposit),
      },
    };
  });
}
