import {
  formatMinorMoney,
  PERSONAL_CATEGORIES,
  type PersonalMonthlySummary as Summary,
} from "@xpense/shared";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
export function PersonalMonthlySummary({ summary }: { summary: Summary }) {
  const totals = [
    ["收入", summary.incomeMinor],
    ["消费", summary.expenseMinor],
    ["退款", summary.refundMinor],
    ["净支出", summary.netExpenseMinor],
    ["结余", summary.netMinor],
  ] as const;
  return (
    <section aria-label="整月统计" className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">{summary.month} 整月统计</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          净支出 = 消费 − 退款；结余 = 收入 − 净支出，不代表账户余额。流水筛选不影响整月统计。
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {totals.map(([label, amount]) => (
          <div key={label} className="min-w-0 rounded-lg border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-2 break-all text-lg font-semibold tabular-nums">
              {formatMinorMoney(amount, "CNY")}
            </dd>
          </div>
        ))}
      </dl>
      <div className="rounded-lg border bg-card p-4">
        <h3 className="text-sm font-medium">消费分类占比</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          占比按退款前消费金额计算，退款按到账月份统计。
        </p>
        {summary.expenseMinor === 0 ? <p className="mt-3 text-sm">本月暂无消费</p> : null}
        {summary.expenseByCategory.length ? (
          <div className="mt-3">
            <Table aria-label="消费分类占比">
              <TableHeader>
                <TableRow>
                  {["分类", "消费", "退款", "净支出", "占比"].map((v) => (
                    <TableHead key={v} className="text-right first:text-left">
                      {v}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.expenseByCategory.map((c) => (
                  <TableRow key={c.categoryKey}>
                    <TableCell>
                      {PERSONAL_CATEGORIES.find((v) => v.key === c.categoryKey)?.label}
                    </TableCell>
                    {[c.amountMinor, c.refundMinor, c.netExpenseMinor].map((v, i) => (
                      <TableCell
                        key={["expense", "refund", "net"][i]}
                        className="text-right tabular-nums"
                      >
                        {formatMinorMoney(v, "CNY")}
                      </TableCell>
                    ))}
                    <TableCell className="text-right tabular-nums">
                      {summary.expenseMinor === 0
                        ? "—"
                        : `${((c.amountMinor / summary.expenseMinor) * 100).toFixed(1)}%`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
