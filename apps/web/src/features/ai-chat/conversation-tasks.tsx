import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { AiChatApi } from "@/services/ai-chat-api";
import { assetNames } from "./asset-preview";
import { BatchPanel } from "./batch-panel";
import { OperationPreview } from "./operation-preview";

export function ConversationTasks({
  api,
  prefix,
  conversationId,
}: {
  api: AiChatApi["tasks"];
  prefix: string[];
  conversationId: string;
}) {
  const mount = useId();
  const query = useQuery({
    queryKey: [...prefix, "tasks", conversationId, mount],
    queryFn: api.list,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (query.isError)
    return (
      <Button variant="link" onClick={() => void query.refetch()}>
        重新加载任务
      </Button>
    );
  const tasks = query.data?.filter(
    (t) =>
      t.conversationId === conversationId &&
      (t.action.startsWith("entry.") || Object.hasOwn(assetNames, t.action)) &&
      (["pending", "draft"].includes(t.status) ||
        (t.status === "completed" && t.action === "entry.update")),
  );
  return (
    <>
      <BatchPanel
        key={conversationId}
        prefix={prefix}
        tasks={tasks ?? []}
        api={api}
        conversationId={conversationId}
        onChange={() => void query.refetch()}
      />
      {tasks?.map((task) => (
        <OperationPreview
          task={task}
          key={`${task.id}-${task.revision}-${task.status}`}
          api={api}
          onChange={() => void query.refetch()}
        />
      ))}
    </>
  );
}
