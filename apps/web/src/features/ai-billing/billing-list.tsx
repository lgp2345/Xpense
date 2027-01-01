import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useStore } from "zustand";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useListSearch } from "@/hooks/use-list-search";
import { billingIdentity, billingKey } from "@/services/ai-billing-query";
import type { Page, PageQuery } from "@/services/ai-billing-types";
import type { WebSessionDependency } from "@/services/web-session";
import { type Filter, UsageFilters } from "./usage-filters";
export type ListProps<Q> = {
  session: WebSessionDependency;
  search: Q;
  onChange: (next: Q) => void;
};
export type Column<T> = [string, (row: T) => ReactNode];

export function BillingTable<T>({ columns, rows }: { columns: Column<T>[]; rows: T[] }) {
  return (
    <div className="min-w-0 rounded-md border">
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            {columns.map(([label]) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={JSON.stringify([row, index + 1])}>
              {columns.map(([label, render]) => (
                <TableCell key={label}>{render(row)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
type Props<Q extends PageQuery, T, D extends Page<T>> = ListProps<Q> & {
  platform?: boolean;
  title: string;
  resource: string;
  load: (q: Q, signal: AbortSignal) => Promise<D>;
  fields: Filter[];
  dates?: boolean;
  parse: (raw: unknown) => Q;
  columns: Column<T>[];
  actions?: ReactNode;
  note?: ReactNode;
  summary?: (data: D) => ReactNode;
  onEdit?: () => void;
};
export function BillingList<Q extends PageQuery, T, D extends Page<T>>({
  title,
  platform,
  session,
  resource,
  load,
  search,
  onChange,
  fields,
  dates,
  parse,
  columns,
  actions,
  note,
  summary,
  onEdit,
}: Props<Q, T, D>) {
  const identity = useStore(session.authStore, billingIdentity);
  const key = (q: Q) =>
    billingKey({ identity, space: platform ? "platform" : "organization" }, resource, q);
  const query = useQuery({ queryKey: key(search), queryFn: ({ signal }) => load(search, signal) });
  const apply = useListSearch(onChange, key);
  const { data } = query;
  return (
    <section className="min-w-0 space-y-4 p-4 text-sm sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold">{title}</h1>
      {note && <p className="text-muted-foreground">{note}</p>}
      <UsageFilters
        key={JSON.stringify(search)}
        fields={fields}
        actions={actions}
        search={search}
        parse={parse}
        dates={dates}
        onChange={apply}
        onEdit={onEdit}
      />
      {query.isPending ? (
        <p role="status">正在加载…</p>
      ) : query.isError || !data ? (
        <p role="alert">
          加载失败，请稍后再试。
          <Button variant="link" onClick={() => void query.refetch()}>
            重试
          </Button>
        </p>
      ) : (
        <>
          {summary?.(data)}
          {data.items.length ? (
            <BillingTable rows={data.items} columns={columns} />
          ) : (
            <p className="p-6 text-center text-muted-foreground">暂无记录</p>
          )}
          <Pagination
            page={search.page}
            total={data.total}
            pageSize={search.pageSize}
            onPageChange={(page) => onChange({ ...search, page })}
            onPageSizeChange={(pageSize) => onChange({ ...search, page: 1, pageSize })}
          />
        </>
      )}
    </section>
  );
}
