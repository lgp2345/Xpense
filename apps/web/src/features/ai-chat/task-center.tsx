import { useQuery } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import { ChevronRight } from "lucide-react";
import { useId, useState } from "react";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 text-sm">
      <div className="flex items-center gap-2">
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
        <Button variant="link" onClick={() => void query.refetch()}>
          刷新任务
        </Button>
      </div>
      {query.isError
        ? "任务读取失败"
        : query.isPending
          ? "加载中"
          : !tasks.length
            ? "暂无任务"
            : null}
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
