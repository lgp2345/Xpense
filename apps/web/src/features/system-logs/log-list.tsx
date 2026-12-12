import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LogCategory, LogQuery, LogSummary } from "@xpense/shared";
import { useState } from "react";
import { useStore } from "zustand";
import { useListSearch } from "@/hooks/use-list-search";
import type { SystemLogsApi } from "@/services/system-logs-api";
import type { WebSessionDependency } from "@/services/web-session";
import { logColumns } from "./log-columns";
import { DetailSheet, LogDetailPanel } from "./log-detail";
import { initialFilters, type LogOrganization, useLogOrganization } from "./log-filters";
import { LogTable } from "./log-table";

export const logTitles = {
  request: "接口日志",
  http: "第三方日志",
  ai: "AI 调用日志",
  sql: "SQL 日志",
  error: "异常日志",
};
const descriptions = {
  request: "查看接口请求、响应状态和耗时",
  http: "查看第三方服务调用及响应情况",
  ai: "查看模型与工具调用记录",
  sql: "查看数据库查询耗时和执行结果",
  error: "查看异常记录及关联调用链路",
};
export function LogPage({
  session,
  category,
}: {
  session: WebSessionDependency;
  category: LogCategory;
}) {
  const organization = useLogOrganization(session);
  const owner = useStore(session.authStore, (s) =>
    s.status === "authenticated" && s.currentUser?.isSuperAdmin ? s.currentUser.id : null,
  );
  if (!owner) return <p>需要平台超级管理员权限。</p>;
  return (
    <LogList
      key={owner + category + organization?.id}
      organization={organization}
      owner={owner}
      api={session.systemLogsApi}
      category={category}
    />
  );
}
function LogList({
  organization,
  api,
  owner,
  category,
}: {
  organization: LogOrganization;
  api: SystemLogsApi;
  owner: string;
  category: LogCategory;
}) {
  const initial = { category, ...initialFilters(organization) };
  const [query, setQuery] = useState<LogQuery>(initial);
  const [selected, select] = useState<LogSummary | null>(null);
  const keyFor = (next: LogQuery) => ["system-logs", owner, next] as const;
  const applyFilters = useListSearch<LogQuery>(setQuery, keyFor);
  const result = useQuery({
    queryKey: keyFor(query),
    queryFn: ({ signal }) => api.list(query, signal),
    placeholderData: keepPreviousData,
    gcTime: 0,
    retry: false,
  });
  const title = logTitles[category];
  return (
    <LogTable
      title={title}
      description={descriptions[category]}
      columns={logColumns(select)}
      result={result}
      page={query.page}
      pageSize={query.pageSize}
      onPageChange={(page, pageSize) => setQuery({ ...query, page, pageSize })}
      organization={organization}
      onSearch={(filters) =>
        applyFilters({ category, page: 1, pageSize: query.pageSize, ...filters })
      }
      onReset={() => applyFilters({ ...initial, pageSize: query.pageSize })}
    >
      {selected && (
        <DetailSheet close={() => select(null)}>
          <LogDetailPanel api={api} owner={owner} id={selected.id} traceId={selected.traceId} />
        </DetailSheet>
      )}
    </LogTable>
  );
}
