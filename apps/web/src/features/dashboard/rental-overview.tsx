import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatMinorMoney, type OrganizationSummary } from "@xpense/shared";
import { ArrowUpRight, CalendarCheck, CalendarClock, ReceiptText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { RentalApi } from "@/services/rental-api";
import type { RentalBillsApi } from "@/services/rental-bills-api";
import { rentalBillsQueryOptions } from "@/services/rental-bills-query";
import { rentalQueryOptions } from "@/services/rental-query";
import { QueryFeedback } from "./query-feedback";

const linkStyle = buttonVariants({
  variant: "ghost",
  size: "sm",
  className: "-mr-2 text-xs text-muted-foreground",
});
export function BillOverview({
  api,
  organization,
}: {
  api: RentalBillsApi;
  organization: OrganizationSummary;
}) {
  const query = useQuery(
    rentalBillsQueryOptions.list(api, organization.id, { status: "active", pageSize: 1 }),
  );
  const page = query.data;
  const groups = page?.totals.byCurrency ?? [
    { currencyCode: organization.baseCurrency, financial: page?.totals.financial },
  ];
  return (
    <Card className="@container/panel min-w-0 gap-4 p-5 shadow-none sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-base font-semibold">
          <ReceiptText className="size-4 text-muted-foreground" aria-hidden="true" />
          账单收退
        </h3>
        <Link className={linkStyle} to="/rentals/bills" search={{ status: "active" }}>
          查看账单
          <ArrowUpRight aria-hidden="true" />
        </Link>
      </div>
      {query.isError || !page ? (
        <QueryFeedback label="账单" failed={query.isError} retry={() => void query.refetch()} />
      ) : page.total === 0 ? (
        <p className="text-sm text-muted-foreground">当前组织暂无有效账单</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground tabular-nums">{page.total} 张有效账单</p>
          {groups.map(({ currencyCode, financial }) => (
            <div key={currencyCode} className="min-w-0 overflow-hidden rounded-lg border">
              <p className="border-b bg-muted/55 px-3 py-1.5 font-mono text-xs font-medium tracking-wide text-muted-foreground">
                {currencyCode}
              </p>
              {financial ? (
                <dl className="grid grid-cols-2 @md/panel:grid-cols-4">
                  {(
                    [
                      ["待收金额", financial.outstandingMinor],
                      ["待退金额", financial.refundableMinor],
                      ["累计已收", financial.receivedMinor],
                      ["累计已退", financial.refundedMinor],
                    ] as const
                  ).map(([label, amount], index) => (
                    <div
                      key={label}
                      className="min-w-0 border-border/80 px-3 py-3 odd:border-r nth-[n+3]:border-t @md/panel:border-t-0 @md/panel:not-last:border-r"
                    >
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd
                        className={
                          index < 2
                            ? "mt-2 break-all text-lg font-semibold leading-tight tracking-tight tabular-nums"
                            : "mt-2 break-all text-base font-medium leading-tight tabular-nums"
                        }
                      >
                        {formatMinorMoney(amount, currencyCode)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="p-3 text-sm text-muted-foreground">暂无收退汇总</p>
              )}
            </div>
          ))}
          <p className="mt-auto text-xs text-muted-foreground">含已结算合同的收退与余额。</p>
        </>
      )}
    </Card>
  );
}
export function ExpiringContracts({
  api,
  organizationId,
}: {
  api: RentalApi;
  organizationId: string;
}) {
  const query = useQuery(
    rentalQueryOptions.contracts(api, organizationId, { status: "expiring_soon", pageSize: 3 }),
  );
  const page = query.data;
  return (
    <Card className="@container/panel min-w-0 gap-4 p-5 shadow-none sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-base font-semibold">
          <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" />
          即将到期的合同
        </h3>
        <Link className={linkStyle} to="/rentals/contracts" search={{ status: "expiring_soon" }}>
          查看合同
          <ArrowUpRight aria-hidden="true" />
        </Link>
      </div>
      {query.isError || !page ? (
        <QueryFeedback label="合同" failed={query.isError} retry={() => void query.refetch()} />
      ) : page.total === 0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
          <CalendarCheck aria-hidden="true" className="size-5 shrink-0 text-success" />
          未来 30 天暂无合同到期
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            未来 30 天内到期{" "}
            <strong className="text-lg font-semibold text-warning tabular-nums">
              {page.total}
            </strong>{" "}
            份
          </p>
          <ul className="divide-y border-t">
            {page.items.map((contract) => {
              const day = (contract.actualEndDate ?? contract.endDate)?.slice(0, 10);
              return (
                <li key={contract.id}>
                  <Link
                    className="group flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-3 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    to="/rentals/contracts/$contractId"
                    params={{ contractId: contract.id }}
                  >
                    <span className="min-w-0">
                      <span className="block break-all font-medium group-hover:underline">
                        {contract.propertyName}
                      </span>
                      <span className="block break-all text-xs text-muted-foreground">
                        {contract.contractNumber}
                      </span>
                    </span>
                    {day && (
                      <time
                        dateTime={day}
                        className="rounded-sm bg-warning/10 px-2 py-1 text-xs text-warning tabular-nums"
                      >
                        {day} 到期
                      </time>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
