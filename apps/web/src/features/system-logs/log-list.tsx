import { useQuery } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import type { LogCategory, LogQuery, LogSummary } from "@xpense/shared";
import { useState } from "react";
import { useStore } from "zustand";
import { SecondaryPageLayout } from "@/components/layout/secondary-page-layout";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
import type { SystemLogsApi } from "@/services/system-logs-api";
import type { WebSessionDependency } from "@/services/web-session";
import { DetailSheet, LogDetailPanel } from "./log-detail";

export const logTitles = {
  request: "接口日志",
  http: "第三方日志",
  ai: "AI 调用日志",
  sql: "SQL 日志",
  error: "异常日志",
};
export function requireLogAccess(...args: Parameters<typeof requirePlatformRouteAccess>) {
  requirePlatformRouteAccess(...args);
  if (args[0].session.authStore.getState().accessScope !== "platform")
    throw redirect({ to: "/forbidden" });
}
export function LogPage({
  session,
  category,
}: {
  session: WebSessionDependency;
  category: LogCategory;
}) {
  const owner = useStore(session.authStore, (s) =>
    s.status === "authenticated" && s.accessScope === "platform" && s.currentUser?.isSuperAdmin
      ? s.currentUser.id
      : null,
  );
  if (!owner) return <p>请切换至有权限的平台账号。</p>;
  return (
    <LogList key={owner + category} owner={owner} api={session.systemLogsApi} category={category} />
  );
}
const fields = [
  ["traceId", "追踪编号"],
  ["requestId", "请求编号"],
  ["route", "路由模板"],
  ["service", "服务或工具"],
  ["userId", "用户编号"],
  ["organizationId", "组织编号"],
  ["httpStatus", "HTTP 状态码"],
  ["from", "开始时间"],
  ["to", "结束时间（不含）"],
] as const;
function LogList({
  api,
  owner,
  category,
}: {
  api: SystemLogsApi;
  owner: string;
  category: LogCategory;
}) {
  const initial = { category, page: 1, pageSize: 20 };
  const [query, setQuery] = useState<LogQuery>(initial);
  const [selected, select] = useState<LogSummary | null>(null);
  const result = useQuery({
    queryKey: ["system-logs", owner, query],
    queryFn: ({ signal }) => api.list(query, signal),
    gcTime: 0,
    retry: false,
  });
  const title = logTitles[category];
  return (
    <SecondaryPageLayout
      title={title}
      breadcrumbs={[
        { key: "logs", label: "日志管理" },
        { key: category, label: title },
      ]}
      actions={
        <Button
          variant="outline"
          disabled={result.isFetching}
          onClick={() => void result.refetch()}
        >
          刷新
        </Button>
      }
    >
      <form
        className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4"
        onReset={() => setQuery(initial)}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const values = Object.fromEntries(
            [...data.entries()]
              .filter(([, v]) => String(v).trim())
              .map(([k, v]) => [
                k,
                k === "from" || k === "to"
                  ? new Date(String(v)).toISOString()
                  : k === "httpStatus"
                    ? Number(v)
                    : k === "slow"
                      ? v === "true"
                      : String(v).trim(),
              ]),
          );
          setQuery({ ...initial, pageSize: query.pageSize, ...values });
        }}
      >
        {fields.map(([name, label]) => (
          <label key={name} htmlFor={`log-${name}`} className="space-y-1 text-sm">
            {label}
            <Input
              id={`log-${name}`}
              name={name}
              type={
                name === "from" || name === "to"
                  ? "datetime-local"
                  : name === "httpStatus"
                    ? "number"
                    : "text"
              }
            />
          </label>
        ))}
        <label className="space-y-1 text-sm">
          耗时
          <select name="slow" className="block h-9 w-full rounded-md border bg-background px-2">
            <option value="">全部</option>
            <option value="true">仅慢调用</option>
            <option value="false">正常耗时</option>
          </select>
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit">查询</Button>
          <Button variant="outline" type="reset">
            重置
          </Button>
        </div>
      </form>
      {result.error ? (
        <p role="alert">{result.error.message}</p>
      ) : result.isPending ? (
        <p>正在加载日志…</p>
      ) : (
        <>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  {["开始时间", "来源", "结果", "耗时", "追踪编号", "操作"].map((label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="h-28 text-center text-muted-foreground">
                      没有符合条件的日志
                    </TableCell>
                  </TableRow>
                )}
                {result.data.items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{new Date(row.startedAt).toLocaleString()}</TableCell>
                    <TableCell>
                      {row.method} {row.route ?? row.model ?? row.service ?? row.category}
                    </TableCell>
                    <TableCell className={row.isError ? "text-destructive" : ""}>
                      {row.httpStatus}{" "}
                      {row.status === "completed"
                        ? "完成"
                        : row.status === "aborted"
                          ? "中断"
                          : "失败"}
                    </TableCell>
                    <TableCell>
                      {row.isSlow ? "慢 · " : ""}
                      {row.durationMs.toFixed(1)} ms
                    </TableCell>
                    <TableCell className="font-mono text-xs" title={row.traceId}>
                      {row.traceId.slice(0, 12)}…
                    </TableCell>
                    <TableCell>
                      <Button size="sm" variant="outline" onClick={() => select(row)}>
                        详情
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={query.page}
            pageSize={query.pageSize}
            total={result.data.total}
            onPageChange={(page) => setQuery({ ...query, page })}
            onPageSizeChange={(pageSize) => setQuery({ ...query, pageSize, page: 1 })}
          />
        </>
      )}
      {selected && (
        <DetailSheet close={() => select(null)}>
          <LogDetailPanel api={api} owner={owner} id={selected.id} traceId={selected.traceId} />
        </DetailSheet>
      )}
    </SecondaryPageLayout>
  );
}
