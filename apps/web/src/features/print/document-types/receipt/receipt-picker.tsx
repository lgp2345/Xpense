import type { RentalCashEntry } from "@xpense/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBillAmount } from "@/features/rental/bills/bill-format";
export function ReceiptPicker({
  receipts,
  onSelect,
  currencyCode,
}: {
  receipts: RentalCashEntry[];
  onSelect: (row: RentalCashEntry | null) => void;
  currencyCode: string;
}) {
  return (
    <Select value="" onValueChange={(id) => onSelect(receipts.find((r) => r.id === id) ?? null)}>
      <SelectTrigger aria-label="选择收款流水">
        <SelectValue placeholder="选择本页收款流水" />
      </SelectTrigger>
      <SelectContent>
        {receipts.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.receiptNumber} · {r.occurredOn} · {formatBillAmount(r.amountMinor, currencyCode)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
