import type { RentalBillDetail } from "../rental-bills.js";

export const sceneCodes = ["rental.bill.collection", "rental.bill.deposit"] as const;
export type SceneCode = (typeof sceneCodes)[number];
type BillType = RentalBillDetail["type"];
export type SceneSummary = {
  moduleCode: "rental_bills";
  sceneCode: SceneCode;
  billType: BillType;
  name: string;
};
const registry = {
  period: {
    moduleCode: "rental_bills",
    sceneCode: sceneCodes[0],
    billType: "period",
    name: "账单收款单",
  },
  deposit: {
    moduleCode: "rental_bills",
    sceneCode: sceneCodes[1],
    billType: "deposit",
    name: "押金收款单",
  },
} satisfies Record<BillType, SceneSummary>;
export function sceneFor(kind: BillType): SceneCode {
  return registry[kind].sceneCode;
}
export function printScenes(): SceneSummary[] {
  return Object.values(registry).map((scene) => ({ ...scene }));
}
