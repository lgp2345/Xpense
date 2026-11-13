import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PersonalEntry } from "@xpense/shared";
import { useState } from "react";
import { useStore } from "zustand";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import {
  invalidatePersonalBookkeeping,
  personalEntryListOptions,
  personalMonthlySummaryOptions,
} from "@/services/personal-bookkeeping-query";
import type { WebSessionDependency } from "@/services/web-session";
import type { PersonalBookkeepingSearch } from "./personal-bookkeeping-search";
import { PersonalEntryDeleteDialog } from "./personal-entry-delete-dialog";
import { PersonalEntryFilters } from "./personal-entry-filters";
import { PersonalEntryFormDialog } from "./personal-entry-form-dialog";
import { PersonalEntryTable } from "./personal-entry-table";
import { PersonalMonthlySummary } from "./personal-monthly-summary";
import { PersonalRefundFormDialog } from "./personal-refund-form-dialog";

type Props = {
  session: WebSessionDependency;
  search: PersonalBookkeepingSearch;
  onSearchChange: (patch: Record<string, unknown>) => void;
};
type Editor =
  | { kind: "entry"; entry: PersonalEntry | null }
  | { kind: "refund"; originalId: string; refund: PersonalEntry | null }
  | { kind: "delete"; entry: PersonalEntry };
export function PersonalBookkeepingPage(props: Props) {
  const userId = useStore(props.session.authStore, (s) =>
    s.status === "authenticated" ? s.currentUser?.id : undefined,
  );
  return userId ? <BookkeepingContent key={userId} {...props} userId={userId} /> : null;
}
function BookkeepingContent({
  session,
  search,
  onSearchChange,
  userId,
}: Props & { userId: string }) {
  const api = session.personalBookkeepingApi,
    client = useQueryClient();
  const [editor, setEditor] = useState<Editor | null>(null);
  const { summaryMonth, ...query } = search;
  const list = useQuery(personalEntryListOptions(api, userId, query));
  const summary = useQuery(personalMonthlySummaryOptions(api, userId, summaryMonth));
  const original = useQuery({
    ...personalEntryListOptions(api, userId, {
      id: editor?.kind === "refund" ? editor.originalId : undefined,
    }),
    enabled: editor?.kind === "refund",
  });
  const isCurrent = () =>
    session.authStore.getState().currentUser?.id === userId &&
    session.authStore.getState().status === "authenticated";
  const saved = async () => {
    if (!isCurrent()) return;
    await invalidatePersonalBookkeeping(client, userId);
    if (!isCurrent()) return;
    const refreshed = client.getQueryData(personalEntryListOptions(api, userId, query).queryKey);
    if (refreshed) {
      const lastPage = Math.max(1, Math.ceil(refreshed.total / search.pageSize));
      if (search.page > lastPage) onSearchChange({ page: lastPage });
    }
  };
  function edit(entry: PersonalEntry) {
    setEditor(
      entry.kind === "refund" && entry.originalEntryId
        ? { kind: "refund", originalId: entry.originalEntryId, refund: entry }
        : { kind: "entry", entry },
    );
  }
  return (
    <main className="min-w-0 space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">个人记账</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            记录自己的收支与退款，与当前组织独立。
          </p>
        </div>
        <Button onClick={() => setEditor({ kind: "entry", entry: null })}>记一笔</Button>
      </header>
      <PersonalEntryFilters search={search} onChange={onSearchChange} />
      {summary.isError ? (
        <div role="alert">
          月报加载失败。
          <Button variant="outline" onClick={() => void summary.refetch()}>
            重试月报
          </Button>
        </div>
      ) : summary.data ? (
        <PersonalMonthlySummary summary={summary.data} />
      ) : (
        <p role="status">正在加载月报…</p>
      )}
      <section aria-label="流水记录" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">流水记录</h2>
          <span className="text-xs text-muted-foreground">共 {list.data?.total ?? 0} 条</span>
        </div>
        {list.isError ? (
          <div role="alert">
            流水加载失败。
            <Button variant="outline" onClick={() => void list.refetch()}>
              重试流水
            </Button>
          </div>
        ) : list.isPending ? (
          <p role="status">正在加载流水…</p>
        ) : list.data.items.length ? (
          <PersonalEntryTable
            entries={list.data.items}
            onEdit={edit}
            onDelete={(entry) => setEditor({ kind: "delete", entry })}
            onRefund={(entry) => setEditor({ kind: "refund", originalId: entry.id, refund: null })}
            onViewRefunds={(entry) =>
              onSearchChange({
                originalEntryId: entry.id,
                kind: "refund",
                categoryKey: undefined,
                dateFrom: "",
                dateTo: "",
                page: 1,
              })
            }
          />
        ) : (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            当前筛选下暂无记录，可调整筛选或记一笔。
          </div>
        )}
        <Pagination
          page={search.page}
          pageSize={search.pageSize}
          total={list.data?.total ?? 0}
          pending={list.isFetching}
          onPageChange={(page) => onSearchChange({ page })}
          onPageSizeChange={(pageSize) => onSearchChange({ pageSize, page: 1 })}
        />
      </section>
      {editor?.kind === "entry" ? (
        <PersonalEntryFormDialog
          key={editor.entry?.id ?? "new"}
          entry={editor.entry}
          open
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          api={api}
          onSaved={saved}
          isCurrent={isCurrent}
        />
      ) : null}
      {editor?.kind === "delete" ? (
        <PersonalEntryDeleteDialog
          entry={editor.entry}
          open
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          api={api}
          onDeleted={saved}
          isCurrent={isCurrent}
        />
      ) : null}
      {editor?.kind === "refund" ? (
        original.data?.items[0] ? (
          <PersonalRefundFormDialog
            key={editor.refund?.id ?? editor.originalId}
            originalEntry={original.data.items[0]}
            refund={editor.refund}
            open
            onOpenChange={(open) => {
              if (!open) setEditor(null);
            }}
            api={api}
            onSaved={saved}
            isCurrent={isCurrent}
            onRefresh={() => void original.refetch()}
          />
        ) : (
          <div
            role={original.isPending ? "status" : "alert"}
            className="flex flex-wrap items-center gap-3 rounded-lg border p-4"
          >
            {original.isPending ? "正在读取原消费…" : "读取原消费失败或记录已不存在"}
            <Button variant="outline" onClick={() => void original.refetch()}>
              重新读取
            </Button>
            <Button variant="ghost" onClick={() => setEditor(null)}>
              取消退款编辑
            </Button>
          </div>
        )
      ) : null}
    </main>
  );
}
