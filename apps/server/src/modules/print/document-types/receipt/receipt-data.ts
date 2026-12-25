import type { ReceiptData, ReceiptLine, RentalContractSpace } from "@xpense/shared";

type Source = {
  receiptNumber: string;
  propertyName: string;
  occurredOn: string;
  amountMinor: number;
  currencyCode: string;
  dueMinor: number;
  spaces: Omit<RentalContractSpace, "rentAllocationMinor">[];
  lines: ReceiptLine[];
};
/** 模板只影响字段呈现，金额按账单和收款各自的整数原值读取。 */
export function mapReceipt(source: Source, creator: string | null): ReceiptData {
  return {
    receiptNumber: source.receiptNumber,
    propertyName: source.propertyName,
    occurredOn: source.occurredOn,
    paidMinor: source.amountMinor,
    dueMinor: source.dueMinor,
    currencyCode: source.currencyCode,
    creator,
    lines: source.lines,
    room:
      source.spaces
        .map(({ spacePath, spaceId, spaceName }) => {
          const path = spacePath.map((node) => node.name);
          if (spacePath.at(-1)?.id !== spaceId) path.push(spaceName);
          return path.join("");
        })
        .join("、") || null,
  };
}
