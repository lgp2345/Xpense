import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ListQuery, Space, WriteResult } from "@xpense/shared";
import { Plus } from "lucide-react";
import { useEffect } from "react";
import { SecondaryPageLayout } from "@/components/layout/secondary-page-layout";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useListSearch } from "@/hooks/use-list-search";
import type { ManagementApi } from "@/services/print-api";
import { clearPrintQueries, invalidatePrintQueries, printKeys } from "@/services/print-query";
import { TemplateFilters } from "./template-filters";
import { TemplateTable } from "./template-table";
export type TemplateRights = Record<"read" | "create" | "update" | "delete", boolean>;
export type TemplateListProps = {
  space: Space;
  api: ManagementApi;
  contextKey: string;
  rights: TemplateRights;
  search: ListQuery;
  onSearchChange: (next: ListQuery) => void;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onCopy: (source: WriteResult) => void;
};
export function TemplateListPage(props: TemplateListProps) {
  const { api, contextKey, rights, search, onSearchChange, onCreate } = props;
  const client = useQueryClient();
  const apply = useListSearch<ListQuery>(onSearchChange, (q) => printKeys.list(contextKey, q));
  const result = useQuery({
    queryKey: printKeys.list(contextKey, search),
    queryFn: ({ signal }) => api.list(search, signal),
    enabled: rights.read,
    retry: false,
    gcTime: 0,
  });
  const write = useMutation({
    mutationFn: (task: () => Promise<unknown>) => task(),
    onSuccess: () => invalidatePrintQueries(client, contextKey),
  });
  useEffect(() => () => clearPrintQueries(client, contextKey), [client, contextKey]);
  const data = result.data;
  useEffect(() => {
    if (data && !data.items.length && search.page > 1)
      onSearchChange({ ...search, page: Math.max(1, Math.ceil(data.total / search.pageSize)) });
  }, [data, search, onSearchChange]);
  if (!rights.read && !rights.create) return <p>暂无模板管理权限</p>;
  const platform = props.space === "platform";
  const actions = rights.create && (
    <Button onClick={onCreate}>
      {!platform && <Plus />}
      新增模板
    </Button>
  );
  const content = rights.read && (
    <>
      <TemplateFilters
        key={JSON.stringify(search)}
        search={search}
        apply={apply}
        pending={result.isFetching}
      />
      {(write.isError || result.isError) && (
        <div role="alert" className="flex items-center gap-3 text-destructive text-sm">
          {write.error?.message ?? result.error?.message}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              write.reset();
              void result.refetch();
            }}
          >
            刷新
          </Button>
        </div>
      )}
      {result.isPending ? (
        <Skeleton className="h-48" />
      ) : data && (platform || data.items.length > 0) ? (
        <TemplateTable {...props} items={data.items} run={write.mutate} busy={write.isPending} />
      ) : null}
      {data?.items.length === 0 && (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          暂无打印模板
        </p>
      )}
      {data && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          pending={result.isFetching}
          onPageChange={(page) => onSearchChange({ ...search, page })}
          onPageSizeChange={(pageSize) => onSearchChange({ ...search, page: 1, pageSize })}
        />
      )}
    </>
  );
  if (platform) {
    return (
      <SecondaryPageLayout
        title="打印管理"
        description="按模块和场景查找系统打印模板，设置默认模板和启用状态。"
        actions={actions}
        breadcrumbs={[
          { key: "platform", label: "平台管理" },
          { key: "print", label: "打印管理" },
        ]}
      >
        {content}
      </SecondaryPageLayout>
    );
  }
  return (
    <main className="min-w-0 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">打印模板</h1>
        {actions}
      </div>
      {content}
    </main>
  );
}
