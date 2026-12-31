import type { ChatMessage } from "@xpense/shared";
import { Copy, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  blocked?: boolean;
  message: ChatMessage;
  disabled: boolean;
  onRegenerate: () => void;
};
export function ChatMessageActions({ blocked, message, disabled, onRegenerate }: Props) {
  const isUser = message.role === "user";
  const [feedback, setFeedback] = useState("");
  if (message.status === "generating" || !message.content || message.content === "当前无权查看")
    return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setFeedback("已复制");
    } catch {
      setFeedback("复制失败，请手动复制");
    }
  }
  return (
    <div
      className={cn(
        "flex items-center gap-1 text-muted-foreground text-xs",
        isUser && "justify-end",
      )}
    >
      {message.sourceMessageId && <span>重新生成的回复</span>}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="复制消息"
        title="复制消息"
        onClick={() => void copy()}
      >
        <Copy />
      </Button>
      {!blocked && message.canRegenerate && message.status === "completed" && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="重新生成"
          title="重新生成"
          disabled={disabled}
          onClick={onRegenerate}
        >
          <RotateCcw />
        </Button>
      )}
      <span role="status" className={isUser ? "order-first" : undefined}>
        {feedback}
      </span>
    </div>
  );
}
