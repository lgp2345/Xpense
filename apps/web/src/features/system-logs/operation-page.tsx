import { useQuery } from "@tanstack/react-query";
import type { OperationQuery } from "@xpense/shared";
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
import type { SystemLogsApi } from "@/services/system-logs-api";
import type { WebSessionDependency } from "@/services/web-session";
import { DetailSheet, JsonDetail, LogDetailPanel } from "./log-detail";

export function OperationPage({ session }: { session: WebSessionDependency }) {
  const owner = useStore(session.authStore, (s) =>
    s.status === "authenticated" && s.accessScope === "platform" && s.currentUser?.isSuperAdmin
      ? s.currentUser.id
      : null,
  );
  return owner ? (
    <Operations key={owner} owner={owner} api={session.systemLogsApi} />
  ) : (
    <p>需要平台超级管理员权限。</p>
  );
}
export function Operations({ owner, api }: { owner: string; api: SystemLogsApi }) {
  const [q, setQuery] = useState<OperationQuery>({ page: 1, pageSize: 20 });
  const [id, select] = useState("");
  const list = useQuery({
    queryKey: ["operations", owner, q],
    queryFn: ({ signal }) => api.operations(q, signal),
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
    <SecondaryPageLayout
      title="操作日志"
      breadcrumbs={[
        { key: "logs", label: "日志管理" },
        { key: "operations", label: "操作日志" },
      ]}
    >
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(
            [...new FormData(e.currentTarget)]
              .filter(([, v]) => String(v).trim())
              .map(([k, v]) => [
                k,
                k === "from" || k === "to" ? new Date(String(v)).toISOString() : String(v).trim(),
              ]),
          );
          setQuery({ page: 1, pageSize: q.pageSize, ...values });
        }}
      >
        {(
          [
            ["targetId", "对象编号"],
            ["targetType", "对象类型"],
            ["action", "操作"],
            ["actorUserId", "操作人编号"],
            ["from", "开始时间"],
            ["to", "结束时间"],
          ] as const
        ).map(([name, label]) => (
          <label key={name} htmlFor={name}>
            {label}
            <Input
              name={name}
              id={name}
              type={name === "from" || name === "to" ? "datetime-local" : "text"}
            />
          </label>
        ))}
        <label>
          结果
          <select name="result" className="block rounded border p-2">
            <option value="">全部</option>
            <option value="succeeded">成功</option>
            <option value="failed">失败</option>
          </select>
        </label>
        <Button type="submit">查询</Button>
      </form>
      {list.error ? (
        <p role="alert">{list.error.message}</p>
      ) : list.data ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                {["时间", "操作", "对象", "结果", "详情"].map((t) => (
                  <TableHead key={t}>{t}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{new Date(row.createdAt).toLocaleString()}</TableCell>
                  <TableCell>{row.action}</TableCell>
                  <TableCell>
                    {row.targetType} {row.targetId}
                  </TableCell>
                  <TableCell>{row.result === "succeeded" ? "成功" : "失败"}</TableCell>
                  <TableCell>
                    <Button variant="outline" onClick={() => select(row.id)}>
                      详情
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!list.data.total && <p>没有符合条件的操作记录</p>}
          <Pagination
            page={q.page}
            pageSize={q.pageSize}
            total={list.data.total}
            onPageChange={(page) => setQuery({ ...q, page })}
            onPageSizeChange={(pageSize) => setQuery({ ...q, page: 1, pageSize })}
          />
        </>
      ) : (
        <p>正在加载操作记录…</p>
      )}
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
    </SecondaryPageLayout>
  );
}
