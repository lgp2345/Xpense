import { useQuery } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import { ChevronRight, ListFilter, ListTodo, RefreshCw } from "lucide-react";
import { useId, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { AiChatApi } from "@/services/ai-chat-api";
import { AssetPreview, assetNames } from "./asset-preview";
import { BatchPanel } from "./batch-panel";

type Api = AiChatApi["tasks"];
const statuses = {
  pending: "待确认",
  draft: "待补充",
  queued: "排队中",
  completed: "已完成",
  cancelled: "已取消",
  expired: "已过期",
};
const titles = {
  ...assetNames,
  "entry.create": "新增流水",
  "entry.update": "修改流水",
  "entry.delete": "删除流水",
  "contract.create": "合同草稿",
};
export function TaskCenter({
  api,
  prefix,
  ids,
  open,
}: {
  api: Api;
  prefix: string[];
  ids: string[];
  open: (id: string) => void;
}) {
  const [filter, setFilter] = useState("all");
  const key = useId();
  const query = useQuery({
    queryKey: [...prefix, "center", key],
    queryFn: api.list,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const tasks = query.data?.filter((t) => filter === "all" || t.status === filter) ?? [];
  const hasTasks = Boolean(query.data?.length);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 text-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b pb-3">
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger aria-label="任务状态" size="sm" className="min-w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            {Object.entries(statuses).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="ghost" onClick={() => void query.refetch()}>
          <RefreshCw aria-hidden className={query.isFetching ? "motion-safe:animate-spin" : ""} />
          刷新任务
        </Button>
      </div>
      {query.isError ? (
        <Alert variant="destructive" className="mt-3">
          <AlertDescription>任务读取失败，请刷新任务重试。</AlertDescription>
        </Alert>
      ) : query.isPending ? (
        <div role="status" className="space-y-5 p-3">
          <span className="sr-only">正在加载任务</span>
          <Skeleton className="h-4 w-40 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-32 motion-reduce:animate-none" />
        </div>
      ) : !tasks.length ? (
        <Empty role="status" className="flex-none px-3 py-8 last:flex-auto last:pb-16">
          <EmptyHeader className="isolate gap-1.5">
            <EmptyMedia
              variant="icon"
              className="relative mb-3 size-12 rounded-xl border bg-popover text-muted-foreground shadow-xs"
            >
              <span
                aria-hidden
                className="absolute inset-0 -z-10 -translate-x-1.5 -translate-y-1 -rotate-12 rounded-xl border bg-muted"
              />
              {hasTasks ? <ListFilter aria-hidden /> : <ListTodo aria-hidden />}
            </EmptyMedia>
            <EmptyTitle className="text-base font-semibold">
              {hasTasks ? "没有符合条件的任务" : "暂无任务"}
            </EmptyTitle>
            <EmptyDescription className="text-xs leading-5">
              {hasTasks ? "切换到「全部状态」查看所有任务。" : "对话中生成的任务会显示在这里。"}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      {tasks.map((t) => (
        <Collapsible key={t.id} className="border-b py-2">
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="h-auto w-full justify-start py-2 text-left whitespace-normal aria-expanded:[&>svg]:rotate-90"
              />
            }
          >
            <ChevronRight aria-hidden />
            {titles[t.action]} · {statuses[t.status]}
          </CollapsibleTrigger>
          <CollapsibleContent className="px-2 py-1">
            <AssetPreview values={t.values} />
            {!t.conversationId ? (
              "来源会话已删除"
            ) : ids.includes(t.conversationId) ? (
              <Button variant="link" onClick={() => t.conversationId && open(t.conversationId)}>
                回到会话
              </Button>
            ) : (
              "请在对应空间加载历史会话"
            )}
          </CollapsibleContent>
        </Collapsible>
      ))}
      <BatchPanel
        api={api}
        prefix={prefix}
        tasks={[]}
        conversationId={null}
        onChange={() => void query.refetch()}
      />
    </div>
  );
}
export function DeleteConversation({
  id,
  space,
  api,
  done,
}: {
  id: string;
  space: ChatSpace;
  api: Api;
  done: () => void;
}) {
  const [cancel, setCancel] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  return (
    <AlertDialog
      onOpenChange={() => {
        setCancel(false);
        setError(false);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button variant="ghost" size="sm">
            删除
          </Button>
        }
      />{" "}
      <AlertDialogContent>
        <AlertDialogTitle>删除会话？</AlertDialogTitle>
        <AlertDialogDescription>
          会话记录和查询快照将删除，未确认的任务将取消。已确认的批次默认继续，已完成的业务记录不受影响。
        </AlertDialogDescription>
        <Label>
          <Checkbox checked={cancel} onCheckedChange={setCancel} />
          同时取消剩余批量操作
        </Label>
        {error && <p role="alert">删除未核实，请检查会话状态或先停止生成。</p>}
        <AlertDialogCancel disabled={busy}>返回</AlertDialogCancel>
        <Button
          disabled={busy}
          variant="destructive"
          onClick={async () => {
            setBusy(true);
            try {
              await api.removeConversation({ id, space, cancelRemaining: cancel });
              done();
            } catch {
              setError(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          确认删除
        </Button>
      </AlertDialogContent>
    </AlertDialog>
  );
}
