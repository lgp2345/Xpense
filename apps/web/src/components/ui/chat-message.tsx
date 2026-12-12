import type { ChatMessageStatus } from "@xpense/shared";
import { type Components, defaultRehypePlugins, Streamdown } from "streamdown";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import { Spinner } from "@/components/ui/spinner";

// 将原始 HTML 当作文本，保留 Streamdown 的清洗和链接保护。
const { raw: _raw, ...safePlugins } = defaultRehypePlugins;
const rehypePlugins = Object.values(safePlugins);
const translations = {
  openExternalLink: "打开外部链接？",
  externalLinkWarning: "即将访问外部网站，请确认链接地址。",
  openLink: "打开链接",
  copyLink: "复制链接",
  copied: "已复制",
  close: "关闭",
};

const markdownComponents = {
  strong: ({ children }) => <strong>{children}</strong>,
  inlineCode: ({ children }) => (
    <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.9em]">{children}</code>
  ),
  code: ({ children, className }) => {
    const language = className?.match(/\blanguage-(\S+)/)?.[1];
    return (
      <CodeBlock size="sm">
        {language && (
          <CodeBlockHeader>
            <CodeBlockTitle>{language}</CodeBlockTitle>
          </CodeBlockHeader>
        )}
        <CodeBlockContent>{children}</CodeBlockContent>
      </CodeBlock>
    );
  },
  // 不自动向模型生成的外部图片地址发起请求。
  img: ({ alt }) => <span>{alt || "图片"}</span>,
} satisfies Components;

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
        <Streamdown
          className="min-w-0 [overflow-wrap:anywhere] [&_p]:whitespace-pre-wrap [&_table]:tabular-nums"
          components={markdownComponents}
          controls={false}
          isAnimating={status === "generating"}
          mode={status === "completed" ? "static" : "streaming"}
          rehypePlugins={rehypePlugins}
          translations={translations}
        >
          {content}
        </Streamdown>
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
