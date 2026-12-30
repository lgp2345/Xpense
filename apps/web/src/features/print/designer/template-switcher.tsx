import { useQuery } from "@tanstack/react-query";
import type { ListQuery } from "@xpense/shared";
import { FileSearch } from "lucide-react";
import { useState } from "react";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { ManagementApi } from "@/services/print-api";
import { printKeys } from "@/services/print-query";
import { TemplateFilters } from "../templates/template-filters";
import type { DesignSession } from "./use-design-session";
export function TemplateSwitcher({
  session,
  api,
  contextKey,
}: {
  session: DesignSession;
  api: ManagementApi;
  contextKey: string;
}) {
  const [search, setSearch] = useState<ListQuery>({
    sceneCode: session.draft.sceneCode,
    page: 1,
    pageSize: 10,
  });
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: printKeys.list(contextKey, search),
    queryFn: ({ signal }) => api.list(search, signal),
    enabled: session.rights.read,
    gcTime: 0,
    retry: false,
  });
  if (!session.rights.read) return null;
  return (
    <div className="space-y-3">
      <TemplateFilters compact search={search} apply={setSearch} pending={isPending} />
      {isError ? (
        <Button variant="outline" onClick={() => void refetch()}>
          重试
        </Button>
      ) : isPending ? (
        "正在加载…"
      ) : !data.items.length ? (
        <Empty role="status" className="px-3 py-8">
          <EmptyHeader className="gap-1">
            <EmptyMedia variant="icon" className="mb-2 text-muted-foreground">
              <FileSearch aria-hidden="true" className="size-5" />
            </EmptyMedia>
            <EmptyTitle className="text-sm font-medium">暂无模板</EmptyTitle>
            <EmptyDescription className="text-xs leading-5">
              试试调整筛选条件或重置筛选
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        data.items.map((item) => (
          <div key={item.id} className="flex items-center gap-1">
            <Button
              className="min-w-0 flex-1 justify-start"
              variant={item.id === session.saved?.id ? "secondary" : "ghost"}
              onClick={() => void session.navigate({ mode: "open", id: item.id })}
            >
              <span className="truncate">{item.name}</span>
            </Button>
            {session.rights.create && item.capabilities.canCopy && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void session.navigate({ mode: "copy", id: item.id, version: item.version })
                }
              >
                复制
              </Button>
            )}
          </div>
        ))
      )}
      {data && data.total > search.pageSize && (
        <Pagination
          page={search.page}
          pageSize={search.pageSize}
          total={data.total}
          onPageChange={(page) => setSearch({ ...search, page })}
        />
      )}
    </div>
  );
}
