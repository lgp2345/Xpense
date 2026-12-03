import type { ChatMessageStatus } from "@xpense/shared";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import { Spinner } from "@/components/ui/spinner";

// 只识别独立行上的围栏，流式回复尚未收到结束围栏时也能展示代码。
function replyBlocks(text: string) {
  const blocks: { kind: "text" | "code"; text: string; language: string; offset: number }[] = [];
  let fence = "";
  let language = "";
  let start = 0;
  function append(end: number) {
    const value = text.slice(start, end).replace(/\r?\n$/, "");
    if (value) blocks.push({ kind: fence ? "code" : "text", text: value, language, offset: start });
  }
  for (const match of text.matchAll(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?(?:\n|$)/gm)) {
    const [, marker = "", info = ""] = match;
    if (fence && (!marker.startsWith(fence) || info.trim())) continue;
    append(match.index);
    fence = fence ? "" : marker;
    language = fence ? info.trim().replace(/\s[\s\S]*$/, "") : "";
    start = match.index + match[0].length;
  }
  append(text.length);
  return blocks;
}

function ReplyText({ text }: { text: string }) {
  const parts = [];
  let start = 0;
  for (const m of text.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*/g)) {
    parts.push(text.slice(start, m.index));
    parts.push(
      m[1] ? (
        <code key={m.index} className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.9em]">
          {m[1]}
        </code>
      ) : (
        <strong key={m.index}>{m[2]}</strong>
      ),
    );
    start = m.index + m[0].length;
  }
  return (
    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {parts}
      {text.slice(start)}
    </p>
  );
}

export function ChatMessageBubble({
  author,
  content,
  status,
}: {
  author: "user" | "assistant";
  content: string;
  status: ChatMessageStatus;
}) {
  if (author === "user") {
    return (
      <Message align="end" role="article" aria-label="我的消息">
        <MessageContent>
          <Bubble align="end" variant="muted">
            <BubbleContent className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {content}
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
    );
  }
  return (
    <Message role="article" aria-label="助手回复">
      <MessageContent className="leading-6">
        {replyBlocks(content).map((block) =>
          block.kind === "code" ? (
            <CodeBlock key={block.offset} size="sm">
              {block.language && (
                <CodeBlockHeader>
                  <CodeBlockTitle>{block.language}</CodeBlockTitle>
                </CodeBlockHeader>
              )}
              <CodeBlockContent>{block.text}</CodeBlockContent>
            </CodeBlock>
          ) : (
            <ReplyText key={block.offset} text={block.text} />
          ),
        )}
        {status !== "completed" && (
          <MessageFooter
            role="status"
            className={status === "failed" ? "px-0 text-destructive" : "items-center px-0"}
          >
            {status === "generating" && (
              <Spinner className="size-3.5" role="presentation" aria-hidden="true" />
            )}
            {status === "generating" ? "正在回复…" : status === "failed" ? "回复失败" : "已中断"}
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
}
