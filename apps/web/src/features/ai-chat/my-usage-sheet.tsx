import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { type RefObject, useState } from "react";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AiBillingApi } from "@/services/ai-billing-api";
import { type BillingQueryScope, billingKey } from "@/services/ai-billing-query";
import type { MyUsage } from "@/services/ai-billing-types";
import { displayTime, notice, tokens, usagePercent } from "./usage-format";
import { UsageTrend } from "./usage-trend";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: AiBillingApi;
  scope: BillingQueryScope;
  current: MyUsage;
  trigger?: RefObject<HTMLButtonElement | null>;
};
export function MyUsageSheet({ open, onOpenChange, current, scope, api, trigger }: Props) {
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(1);
  const periodId = selected || current.periodId;
  const periods = useInfiniteQuery({
    enabled: open,
    queryKey: billingKey(scope, "periods"),
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) =>
      api.periods({ scope: scope.space, page: pageParam, pageSize: 20 }, signal),
    getNextPageParam: (data, _, last) => (last * 20 < data.total ? last + 1 : undefined),
  });
  const past = !!periodId && periodId !== current.periodId;
  const summary = useQuery({
    queryKey: billingKey(scope, "me", { periodId }),
    enabled: open && past,
    queryFn: ({ signal }) => api.me({ scope: scope.space, periodId: selected }, signal),
  });
  const detail = past ? summary.data : current;
  const list = useQuery({
    queryKey: billingKey(scope, "conversations", { periodId, page }),
    enabled: open && !!periodId,
    queryFn: ({ signal }) =>
      api.conversations(
        { scope: scope.space, periodId: periodId ?? "", page, pageSize: 10 },
        signal,
      ),
  });
  const error = [periods, ...(past ? [summary] : []), ...(periodId ? [list] : [])].find(
    (q) => q.isError,
  );
  const reminder = notice(current);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        finalFocus={trigger}
        className="w-full overflow-y-auto sm:max-w-[520px]"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <SheetHeader>
          <SheetTitle>我的 AI 用量</SheetTitle>
          <SheetDescription>
            仅统计我在当前组织的消耗。账期按 {current.timezone} 计算，结束日不计入。
          </SheetDescription>
          {reminder && (
            <p className={current.status === "expired" ? "text-destructive" : "text-warning"}>
              {reminder}
            </p>
          )}
        </SheetHeader>
        <div className="space-y-5 px-4 pb-4 text-sm tabular-nums">
          {periods.data?.pages[0]?.total ? (
            <Select
              value={periodId ?? ""}
              onValueChange={(id) => {
                setPage(1);
                setSelected(id);
              }}
            >
              <SelectTrigger className="w-full" aria-label="账期">
                <SelectValue placeholder="选择账期" />
              </SelectTrigger>
              <SelectContent>
                {periods.data.pages
                  .flatMap((p) => p.items)
                  .map((p) => (
                    <SelectItem key={p.periodId} value={p.periodId}>
                      {p.start} 至 {p.end}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          ) : null}
          {periods.hasNextPage && (
            <Button variant="link" onClick={() => void periods.fetchNextPage()}>
              加载更早账期
            </Button>
          )}
          {error ? (
            <p role="alert">
              加载失败，请稍后重试。
              <Button variant="link" onClick={() => void error.refetch()}>
                重试
              </Button>
            </p>
          ) : periods.isPending || (periodId && (!detail || list.isPending)) ? (
            <p role="status">正在加载用量…</p>
          ) : !periodId ? (
            <p>暂无当前账期</p>
          ) : (
            detail && (
              <>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border p-4">
                  {[
                    ["我的用量", tokens(detail.used)],
                    ["个人剩余", detail.limit === null ? "共享组织额度" : tokens(detail.remaining)],
                    ["组织用量", tokens(detail.orgUsed)],
                    ["组织剩余", tokens(detail.orgRemaining)],
                    ["个人额度", detail.limit === null ? "未设上限" : tokens(detail.limit)],
                    ["组织额度", tokens(detail.orgLimit)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="font-medium break-all">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p>
                  {detail.limit === null ? "组织使用率" : "个人使用率"}{" "}
                  {(detail.limit === null
                    ? usagePercent(detail.orgUsed, detail.orgLimit)
                    : usagePercent(detail.used, detail.limit)) ?? "—"}
                </p>
                <UsageTrend daily={detail.daily} />
                <section>
                  <h3 className="mb-2 font-medium">按会话汇总</h3>
                  {list.data?.items.length ? (
                    <ul className="divide-y">
                      {list.data.items.map((row) => (
                        <li key={`${row.lastUsedAt}-${row.title}-${row.tokens}`} className="py-2">
                          <h4 className="break-all">
                            {row.deletedCount
                              ? `已删除会话（${row.deletedCount} 个）`
                              : (row.title ?? "会话不可见")}
                          </h4>
                          <p className="text-xs text-muted-foreground">
                            {displayTime(row.lastUsedAt, detail.timezone)} · {row.messages} 次消息 ·{" "}
                            {tokens(row.tokens)} Token
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">本期暂无会话用量</p>
                  )}
                  {(list.data?.total ?? 0) > 10 && (
                    <Pagination
                      page={page}
                      total={list.data?.total}
                      pageSize={10}
                      onPageChange={setPage}
                    />
                  )}
                </section>
              </>
            )
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
