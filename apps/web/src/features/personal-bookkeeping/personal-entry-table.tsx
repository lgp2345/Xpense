import { formatMinorMoney, PERSONAL_CATEGORIES, type PersonalEntry } from "@xpense/shared";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const names = { income: "收入", expense: "支出", refund: "退款" };
export function PersonalEntryTable({
  entries,
  onEdit,
  onDelete,
  onRefund,
  onViewRefunds,
}: {
  entries: PersonalEntry[];
  onEdit: (entry: PersonalEntry) => void;
  onDelete: (entry: PersonalEntry) => void;
  onRefund: (entry: PersonalEntry) => void;
  onViewRefunds: (entry: PersonalEntry) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">个人收支流水</caption>
        <thead className="border-b bg-muted/40">
          <tr>
            {["日期", "类型 / 分类", "金额", "备注", "操作"].map((v) => (
              <th key={v} className="p-3 text-left font-medium whitespace-nowrap">
                {v}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} className="border-b last:border-b-0">
              <td className="p-3 align-top whitespace-nowrap">{entry.occurredOn}</td>
              <td className="p-3 align-top whitespace-nowrap">
                <span>{names[entry.kind]}</span>
                <div className="text-muted-foreground">
                  {PERSONAL_CATEGORIES.find((c) => c.key === entry.categoryKey)?.label}
                </div>
              </td>
              <td className="p-3 text-right align-top tabular-nums whitespace-nowrap">
                <div>{formatMinorMoney(entry.amountMinor, "CNY")}</div>
                {entry.kind === "expense" ? (
                  <div className="mt-1 text-xs text-muted-foreground">
                    已退 {formatMinorMoney(entry.refundedMinor ?? 0, "CNY")}
                    <br />
                    可退 {formatMinorMoney(entry.refundableMinor ?? 0, "CNY")}
                  </div>
                ) : null}
              </td>
              <td className="min-w-32 max-w-80 p-3 align-top whitespace-pre-wrap break-all">
                {entry.note || "—"}
              </td>
              <td className="p-3 align-top">
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" onClick={() => onEdit(entry)}>
                    编辑
                  </Button>
                  {entry.kind === "expense" && (entry.refundedMinor ?? 0) > 0 ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled
                            focusableWhenDisabled
                            aria-describedby={`delete-reason-${entry.id}`}
                          >
                            删除
                          </Button>
                        }
                      />
                      <TooltipContent id={`delete-reason-${entry.id}`}>
                        存在有效退款，请先删除退款记录
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => onDelete(entry)}>
                      删除
                    </Button>
                  )}
                  {entry.kind === "expense" ? (
                    <>
                      {(entry.refundableMinor ?? 0) > 0 ? (
                        <Button size="sm" variant="outline" onClick={() => onRefund(entry)}>
                          退款
                        </Button>
                      ) : null}
                      {(entry.refundedMinor ?? 0) > 0 ? (
                        <Button size="sm" variant="ghost" onClick={() => onViewRefunds(entry)}>
                          查看退款
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
