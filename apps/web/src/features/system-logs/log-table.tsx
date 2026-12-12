import type { UseQueryResult } from "@tanstack/react-query";
import {
  type ColumnDef,
  type ColumnVisibilityState,
  columnVisibilityFeature,
  flexRender,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { PageResult } from "@xpense/shared";
import { type ComponentProps, type ReactNode, useState } from "react";
import { DataTableViewOptions } from "@/components/data-table/view-options";
import { ListPageSkeleton } from "@/components/list-loading-state";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LogFilters } from "./log-filters";

const features = tableFeatures({ columnVisibilityFeature });
export type LogColumn<T extends object> = ColumnDef<typeof features, T>;
type Props<T extends object> = Omit<ComponentProps<typeof LogFilters>, "actions" | "pending"> & {
  description: string;
  columns: LogColumn<T>[];
  result: UseQueryResult<PageResult<T>>;
  page: number;
  pageSize: number;
  onPageChange: (page: number, pageSize: number) => void;
  children: ReactNode;
};
export function LogTable<T extends object>({
  columns,
  description,
  result,
  page,
  pageSize,
  onPageChange,
  children,
  ...filters
}: Props<T>) {
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({});
  const table = useTable({
    features,
    columns,
    data: result.data?.items ?? [],
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
  });
  const refresh = () => void result.refetch();
  const { title } = filters;
  return (
    <main className="min-w-0 space-y-4 p-4 sm:p-6 lg:p-8">
      <header>
        <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      <LogFilters
        {...filters}
        pending={result.isFetching}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={result.isFetching}
              onClick={refresh}
            >
              刷新
            </Button>
            {!result.isPending && <DataTableViewOptions table={table} />}
          </>
        }
      />
      {result.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>{result.error.message || `加载${title}失败，请稍后重试。`}</span>
          <Button variant="outline" size="sm" onClick={refresh} disabled={result.isFetching}>
            重试
          </Button>
        </div>
      )}
      {result.isPending && <ListPageSkeleton label={`正在加载${title}...`} />}
      {result.data && (
        <>
          {result.data.items.length ? (
            <Card aria-busy={result.isFetching}>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    {table.getHeaderGroups().map((group) => (
                      <TableRow key={group.id}>
                        {group.headers.map((header) => (
                          <TableHead key={header.id} colSpan={header.colSpan}>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">没有匹配的{title}。</p>
          )}
          <Pagination
            aria-label={`${title}分页`}
            page={page}
            pageSize={pageSize}
            total={result.data.total}
            pending={result.isFetching}
            pendingLabel="加载中"
            onPageChange={(next) => onPageChange(next, pageSize)}
            onPageSizeChange={(size) => onPageChange(1, size)}
          />
        </>
      )}
      {children}
    </main>
  );
}
