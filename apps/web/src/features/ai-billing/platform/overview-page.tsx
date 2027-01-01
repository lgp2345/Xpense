import { useQuery } from "@tanstack/react-query";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { tokens } from "@/features/ai-chat/usage-format";
import { useListSearch } from "@/hooks/use-list-search";
import { billingIdentity, billingKey } from "@/services/ai-billing-query";
import type { ListProps } from "../billing-list";
import { reportSearch } from "../billing-search";
import { UsageFilters } from "../usage-filters";
import { reportFields } from "./report-fields";

type Search = ReturnType<typeof reportSearch>;
function filters({ page: _, pageSize: __, ...rest }: Search) {
  return rest;
}
export function OverviewPage({ session, search, onChange }: ListProps<Search>) {
  const identity = useStore(session.authStore, billingIdentity);
  const key = (q: Search) => billingKey({ identity, space: "platform" }, "overview", filters(q));
  const update = useListSearch(onChange, key);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: key(search),
    queryFn: ({ signal }) => session.aiBillingApi.overview(filters(search), signal),
  });
  return (
    <section className="min-w-0 space-y-5 p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold">运营概览</h1>
      <p className="text-sm text-muted-foreground">
        按北京时间统计，金额单位为人民币元。预估毛利按分摊收入扣除已核算及估算成本，退款已在分摊收入中冲减。
      </p>
      <UsageFilters
        fields={reportFields}
        dates
        key={JSON.stringify(search)}
        search={search}
        onChange={update}
        parse={reportSearch}
      />
      {isPending ? (
        <p role="status">正在加载…</p>
      ) : isError || !data ? (
        <p role="alert">
          加载失败
          <Button variant="link" onClick={() => void refetch()}>
            重试
          </Button>
        </p>
      ) : (
        <>
          {(data.pendingCount > 0 || data.unavailableCount > 0) && (
            <p role="status" className="text-sm text-warning">
              成本尚不完整，预估毛利未扣除待核算和无法核算的调用。
            </p>
          )}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
            {(
              [
                ["分摊收入", data.revenue],
                ["预估毛利", data.margin],
                ["预估毛利率", data.marginRate === null ? "—" : `${data.marginRate}%`],
                ["确认 Token", tokens(data.tokens)],
                ["实际收款", data.receipts],
                ["实际退款", data.refunds],
                ["已核算成本", data.calculatedCost],
                ["估算成本", data.estimatedCost],
                ["待核算（笔）", data.pendingCount],
                ["无法核算（笔）", data.unavailableCount],
                ["其中平台自用成本", data.platformCost],
                ["其中平台自用 Token", tokens(data.platformTokens)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="space-y-2 bg-card p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold break-all tabular-nums">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
