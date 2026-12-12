import type { LogSummary, OperationSummary } from "@xpense/shared";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { organizationLabel } from "./log-filters";
import type { LogColumn } from "./log-table";

function eventTime(value: string) {
  return (
    <span className="font-medium tabular-nums">
      {format(new Date(value), "yyyy-MM-dd HH:mm:ss.SSS")}
    </span>
  );
}
function details<T extends object>(select: (row: T) => void): LogColumn<T> {
  return {
    id: "详情",
    enableHiding: false,
    header: () => <span>详情</span>,
    cell: ({ row }) => (
      <Button size="sm" variant="outline" onClick={() => select(row.original)}>
        详情
      </Button>
    ),
  };
}
export function logColumns(select: (row: LogSummary) => void): LogColumn<LogSummary>[] {
  return [
    {
      id: "开始时间",
      accessorKey: "startedAt",
      header: () => <span>开始时间</span>,
      cell: ({ row }) => eventTime(row.original.startedAt),
    },
    {
      id: "组织",
      accessorKey: "organizationId",
      header: () => <span>组织</span>,
      cell: ({ row }) => organizationLabel(row.original),
    },
    {
      id: "来源",
      accessorKey: "route",
      header: () => <span>来源</span>,
      cell: ({ row: { original: r } }) => (
        <>
          {r.method} {r.route ?? r.model ?? r.service ?? r.category}
        </>
      ),
    },
    {
      id: "结果",
      accessorKey: "status",
      header: () => <span>结果</span>,
      cell: ({ row: { original: r } }) => (
        <span className={r.isError ? "text-destructive" : undefined}>
          {r.httpStatus}{" "}
          {r.status === "completed" ? "完成" : r.status === "aborted" ? "中断" : "失败"}
        </span>
      ),
    },
    {
      id: "耗时",
      accessorKey: "durationMs",
      header: () => <span>耗时</span>,
      cell: ({ row: { original: r } }) => (
        <>
          {r.isSlow ? "慢 · " : ""}
          {r.durationMs.toFixed(1)} ms
        </>
      ),
    },
    {
      id: "追踪编号",
      accessorKey: "traceId",
      header: () => <span>追踪编号</span>,
      cell: ({ row: { original: r } }) => (
        <span className="font-mono text-xs" title={r.traceId}>
          {r.traceId.slice(0, 12)}…
        </span>
      ),
    },
    details(select),
  ];
}
export function operationColumns(
  select: (row: OperationSummary) => void,
): LogColumn<OperationSummary>[] {
  return [
    {
      id: "时间",
      accessorKey: "createdAt",
      header: () => <span>时间</span>,
      cell: ({ row }) => eventTime(row.original.createdAt),
    },
    {
      id: "组织",
      accessorKey: "organizationId",
      header: () => <span>组织</span>,
      cell: ({ row }) => organizationLabel(row.original),
    },
    { id: "操作", accessorKey: "action", header: () => <span>操作</span> },
    {
      id: "对象",
      accessorKey: "targetType",
      header: () => <span>对象</span>,
      cell: ({ row: { original: r } }) => (
        <>
          {r.targetType} {r.targetId}
        </>
      ),
    },
    {
      id: "结果",
      accessorKey: "result",
      header: () => <span>结果</span>,
      cell: ({ row }) => (row.original.result === "succeeded" ? "成功" : "失败"),
    },
    details(select),
  ];
}
