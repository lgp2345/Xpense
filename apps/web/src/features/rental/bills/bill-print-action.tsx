import { type PermissionKey, type RentalBillSummary, sceneFor } from "@xpense/shared";
import { Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  PrintPreviewDialog,
  type PrintPreviewProps,
} from "@/features/print/preview/print-preview-dialog";

export type BillPrinting = Pick<PrintPreviewProps, "api" | "contextKey">;
export function useBillPrint(
  printing: BillPrinting | undefined,
  permissions: readonly PermissionKey[],
  items: RentalBillSummary[],
) {
  const [active, setActive] = useState<{ id: string; context: string } | null>(null);
  const allowed =
    permissions.includes("rental_bills:read") && permissions.includes("rental_bills:print");
  const current = items.find((b) => b.id === active?.id && b.status !== "voided");
  useEffect(() => () => setActive(null), []);
  if (active && (!current || !allowed || active.context !== printing?.contextKey)) setActive(null);
  if (!printing || !allowed) return {};
  return {
    onPrint: (bill: RentalBillSummary) => setActive({ id: bill.id, context: printing.contextKey }),
    dialog:
      current && active?.context === printing.contextKey ? (
        <PrintPreviewDialog
          {...printing}
          authorized
          target={{
            businessId: current.id,
            billNumber: current.billNumber,
            sceneCode: sceneFor(current.type),
          }}
          onClose={() => setActive(null)}
        />
      ) : null,
  };
}
export function BillPrintAction({
  bill,
  onPrint,
}: {
  bill: RentalBillSummary;
  onPrint: (bill: RentalBillSummary) => void;
}) {
  const disabled = bill.status === "voided";
  const action = (
    <Button variant="outline" size="sm" disabled={disabled} onClick={() => onPrint(bill)}>
      <Printer />
      打印
    </Button>
  );
  if (!disabled) return action;
  return (
    <Tooltip>
      <TooltipTrigger tabIndex={0} aria-label="作废账单无法打印" render={<span />}>
        {action}
      </TooltipTrigger>
      <TooltipContent>作废账单无法打印</TooltipContent>
    </Tooltip>
  );
}
