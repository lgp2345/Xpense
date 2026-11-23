import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatMinorMoney, PERSONAL_CATEGORIES } from "@xpense/shared";
import { ArrowDownLeft, ArrowUpRight, ChartPie, Wallet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { normalizePersonalBookkeepingSearch } from "@/features/personal-bookkeeping/personal-bookkeeping-search";
import type { PersonalBookkeepingApi } from "@/services/personal-bookkeeping-api";
import { personalMonthlySummaryOptions } from "@/services/personal-bookkeeping-query";
import { QueryFeedback } from "./query-feedback";

export function PersonalOverview({
  api,
  userId,
  month,
}: {
  api: PersonalBookkeepingApi;
  userId: string;
  month: string;
}) {
  const query = useQuery(personalMonthlySummaryOptions(api, userId, month));
  if (query.isError || !query.data)
    return (
      <Card className="p-5">
        <QueryFeedback label="个人月报" failed={query.isError} retry={() => void query.refetch()} />
      </Card>
    );
  const summary = query.data;
  const money = (amount: number) => formatMinorMoney(amount, summary.currencyCode);
  const ranked = summary.expenseByCategory
    .filter((row) => row.amountMinor > 0)
    .sort((left, right) => right.amountMinor - left.amountMinor);
  const colors = ["var(--chart-2)", "var(--chart-3)", "var(--chart-5)"];
  // 灰色底环保留前三类之外的消费占比。
  let offset = 0;
  const segments = ranked.slice(0, 3).map((row, index) => {
    const percent = (row.amountMinor / summary.expenseMinor) * 100;
    const segment = { ...row, percent, offset, color: colors[index] };
    offset += percent;
    return segment;
  });
  return (
    <Card className="grid min-w-0 gap-0 overflow-hidden rounded-xl p-0 shadow-none @3xl:grid-cols-2">
      <div className="flex min-w-0 flex-col justify-between gap-5 border-b bg-chart-2/[0.06] p-5 sm:p-6 @3xl:border-r @3xl:border-b-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-medium">
            <Wallet aria-hidden="true" className="size-4 text-success" />
            本月结余
          </h3>
          <Link
            className={buttonVariants({ variant: "ghost", size: "sm", className: "-mr-2 text-xs" })}
            to="/personal/bookkeeping"
            search={normalizePersonalBookkeepingSearch({ summaryMonth: month })}
          >
            查看账本
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
        <div>
          <p className="break-all text-4xl font-semibold leading-tight tracking-tight tabular-nums sm:text-5xl">
            {money(summary.netMinor)}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            收入减去净支出，已计入当月退款
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-chart-2/20 pt-4">
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ArrowDownLeft aria-hidden="true" className="size-3.5 text-success" />
              本月收入
            </dt>
            <dd className="mt-1 break-all text-base font-semibold tabular-nums">
              {money(summary.incomeMinor)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ArrowUpRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
              本月净支出
            </dt>
            <dd className="mt-1 break-all text-base font-semibold tabular-nums">
              {money(summary.netExpenseMinor)}
            </dd>
          </div>
        </dl>
      </div>
      <div className="@container/spend flex min-w-0 flex-col gap-4 p-5 sm:p-6">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">主要消费分类</h3>
          <span className="text-xs text-muted-foreground">按退款前消费额</span>
        </header>
        {segments.length ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 @xs/spend:flex-row @xs/spend:gap-6">
            <div className="relative grid size-24 shrink-0 place-items-center @xs/spend:size-28">
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                className="absolute inset-0 size-full -rotate-90 fill-none"
                strokeWidth="9"
              >
                <circle cx="50" cy="50" r="43" stroke="var(--muted)" />
                {segments.map((segment) => (
                  <circle
                    key={segment.categoryKey}
                    cx="50"
                    cy="50"
                    r="43"
                    pathLength="100"
                    stroke={segment.color}
                    strokeDasharray={`${segment.percent} ${100 - segment.percent}`}
                    strokeDashoffset={-segment.offset}
                  />
                ))}
              </svg>
              <span className="text-sm font-medium text-muted-foreground">消费占比</span>
            </div>
            <ol className="w-full min-w-0 flex-1 divide-y">
              {segments.map((segment) => (
                <li
                  key={segment.categoryKey}
                  className="grid grid-cols-[auto_minmax(3em,1fr)_minmax(0,auto)] items-center gap-x-2 py-2 text-sm"
                >
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-sm"
                    style={{ backgroundColor: segment.color }}
                  />
                  <span>
                    {
                      PERSONAL_CATEGORIES.find((category) => category.key === segment.categoryKey)
                        ?.label
                    }
                  </span>
                  <span className="break-all text-right font-medium tabular-nums">
                    {money(segment.amountMinor)}
                    <span className="ml-2 inline-block min-w-9 text-xs font-normal text-muted-foreground">
                      {Number(segment.percent.toFixed(1))}%
                    </span>
                  </span>
                </li>
              ))}
              {ranked.length > segments.length && (
                <li className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
                  <span aria-hidden="true" className="size-2 rounded-sm border bg-muted" />
                  其余分类
                </li>
              )}
            </ol>
          </div>
        ) : (
          <div className="my-auto flex items-center gap-3 rounded-lg border border-dashed px-4 py-5 text-sm text-muted-foreground">
            <ChartPie aria-hidden="true" className="size-5 shrink-0" />
            本月暂无消费记录
          </div>
        )}
        <dl className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
          {(
            [
              ["消费", summary.expenseMinor],
              ["退款", summary.refundMinor],
            ] as const
          ).map(([label, amount]) => (
            <div key={label} className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{money(amount)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}
