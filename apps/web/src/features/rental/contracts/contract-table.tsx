import { formatMinorMoney, type RentalContractSummary } from "@xpense/shared";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useOrganizationCurrency } from "@/features/organizations/organization-currency";
import { formatContractDateTime } from "./contract-date-time";

import { ContractStatusBadge } from "./contract-status";

export function ContractTable({
  items,
  onNavigate,
}: {
  items: RentalContractSummary[];
  onNavigate: (contractId: string) => void;
}) {
  const currencyCode = useOrganizationCurrency();

  return (
    <div data-testid="contract-table" className="overflow-hidden rounded-lg border">
      <Table aria-label="合同列表">
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead className="p-3">合同</TableHead>
            <TableHead className="p-3">房产 / 空间</TableHead>
            <TableHead className="p-3">租期</TableHead>
            <TableHead className="p-3">租金</TableHead>
            <TableHead className="p-3">承租方</TableHead>
            <TableHead className="p-3">状态</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell className="p-3">
                <ContractLink item={item} onNavigate={onNavigate} />
              </TableCell>
              <TableCell className="p-3 whitespace-normal break-words">
                {item.propertyName} · {item.spaceNames.join("、") || "未指定空间"}
              </TableCell>
              <TableCell className="p-3">
                {formatContractDateTime(item.startDate) ?? "未开始"} 至{" "}
                {formatContractDateTime(item.endDate) ?? "未结束"}
              </TableCell>
              <TableCell className="p-3 tabular-nums">
                {formatMoney(item.rentAmountMinor, currencyCode)}
              </TableCell>
              <TableCell className="p-3 whitespace-normal break-words">
                {item.tenantNames.join("、") || "未指定承租方"}
              </TableCell>
              <TableCell className="p-3">
                <ContractStatusBadge status={item.displayStatus} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function ContractLink({
  item,
  onNavigate,
}: {
  item: RentalContractSummary;
  onNavigate: (id: string) => void;
}) {
  return (
    <a
      href={`/rentals/contracts/${item.id}`}
      className="font-medium underline-offset-4 hover:underline"
      onClick={(event) => {
        event.preventDefault();
        onNavigate(item.id);
      }}
    >
      {item.contractNumber}
    </a>
  );
}

export function formatMoney(amount: number | null, currencyCode: string): string {
  return amount === null ? "未设置" : formatMinorMoney(amount, currencyCode);
}
