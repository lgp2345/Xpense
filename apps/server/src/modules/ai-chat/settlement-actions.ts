import { ConflictException } from "@nestjs/common";
import type { RentalSettlementPreview } from "@xpense/shared";
export function settlementSummary(preview: RentalSettlementPreview) {
  if (!preview.canConfirm)
    throw new ConflictException(
      "请核实实际结束日期并补齐结算信息 " + preview.missingFields.join("、"),
    );
  const {
    version,
    finalCostMinor,
    receivedMinor,
    refundedMinor,
    differenceMinor,
    effectiveEndDate,
  } = preview;
  return {
    version,
    finalCostMinor,
    receivedMinor,
    refundedMinor,
    differenceMinor,
    effectiveEndDate,
  };
}
