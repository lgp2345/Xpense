import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { OperationQuery } from "@xpense/shared";
import { useState } from "react";
import { useStore } from "zustand";
import { useListSearch } from "@/hooks/use-list-search";
import type { SystemLogsApi } from "@/services/system-logs-api";
import type { WebSessionDependency } from "@/services/web-session";
import { operationColumns } from "./log-columns";
import { DetailSheet, JsonDetail, LogDetailPanel } from "./log-detail";
import { initialFilters, type LogOrganization, useLogOrganization } from "./log-filters";
import { LogTable } from "./log-table";

export function OperationPage({ session }: { session: WebSessionDependency }) {
  const organization = useLogOrganization(session);
  const owner = useStore(session.authStore, (s) =>
    s.status === "authenticated" && s.currentUser?.isSuperAdmin ? s.currentUser.id : null,
  );
  return owner ? (
    <Operations
      key={owner + organization?.id}
      organization={organization}
      owner={owner}
      api={session.systemLogsApi}
    />
  ) : (
    <p>需要平台超级管理员权限。</p>
  );
}
export function Operations({
  owner,
  api,
  organization = null,
}: {
  organization?: LogOrganization;
  owner: string;
  api: SystemLogsApi;
}) {
  const [q, setQuery] = useState<OperationQuery>(initialFilters(organization));
  const [id, select] = useState("");
  const keyFor = (next: OperationQuery) => ["operations", owner, next] as const;
  const applyFilters = useListSearch<OperationQuery>(setQuery, keyFor);
  const list = useQuery({
    queryKey: keyFor(q),
    queryFn: ({ signal }) => api.operations(q, signal),
    placeholderData: keepPreviousData,
    gcTime: 0,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["operation", owner, id],
    queryFn: ({ signal }) => api.operation(id, signal),
    gcTime: 0,
    retry: false,
    enabled: !!id,
  });
  return (
    <LogTable
      operations
      title="操作日志"
      description="查看操作对象、执行结果和变更详情"
      columns={operationColumns((row) => select(row.id))}
      result={list}
      page={q.page}
      pageSize={q.pageSize}
      onPageChange={(page, pageSize) => setQuery({ ...q, page, pageSize })}
      organization={organization}
      onSearch={(filters) => applyFilters({ page: 1, pageSize: q.pageSize, ...filters })}
      onReset={() => applyFilters({ ...initialFilters(organization), pageSize: q.pageSize })}
    >
      {id && (
        <DetailSheet close={() => select("")}>
          {detail.data ? (
            <>
              <h3>操作记录</h3>
              <JsonDetail value={detail.data} />
              {detail.data.traceId ? (
                <LogDetailPanel
                  key={id}
                  owner={owner}
                  api={api}
                  id=""
                  traceId={detail.data.traceId}
                />
              ) : (
                <p>未采集关联链路</p>
              )}
            </>
          ) : (
            <p>{detail.error?.message ?? "正在加载详情…"}</p>
          )}
        </DetailSheet>
      )}
    </LogTable>
  );
}
