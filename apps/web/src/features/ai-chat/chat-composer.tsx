import { useForm } from "@tanstack/react-form";
import { ArrowUp, FileText, Square, X } from "lucide-react";
import { useContext, useSyncExternalStore } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChatUsage } from "./usage-trigger";
import { Entitlement } from "./use-chat-entitlement";

// 桌面端分屏时视口也可能很窄，按主要指针类型显示换行提示。
const touchQuery = "(pointer: coarse)";
function subscribePointerChange(notify: () => void) {
  const query = window.matchMedia(touchQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

const inputSchema = z.object({ text: z.string().trim().min(1).max(8000) });
type Props = {
  reference?: { label: string; onRemove: () => void };
  draft?: string;
  onDraft: (text: string) => void;
  disabledReason?: string;
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
};
export function ChatComposer({
  reference,
  draft,
  onDraft,
  disabledReason,
  running,
  onSend,
  onStop,
}: Props) {
  const { banner, summary, refresh } = useContext(Entitlement);
  const isTouch = useSyncExternalStore(
    subscribePointerChange,
    () => window.matchMedia(touchQuery).matches,
  );
  const form = useForm({
    defaultValues: { text: draft ?? "" },
    validators: { onSubmit: inputSchema },
    onSubmit: ({ value, formApi }) => {
      if (disabledReason) return;
      onSend(value.text.trim());
      onDraft("");
      formApi.reset({ text: "" });
    },
  });
  return (
    <form
      className="shrink-0 bg-background px-4 pt-2 pb-4 sm:px-6 sm:pb-6"
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      {banner && (
        <p
          role="status"
          className={
            summary?.status === "expired"
              ? "mb-2 text-xs text-destructive"
              : "mb-2 text-xs text-warning"
          }
        >
          {banner}
          {!summary && refresh && (
            <Button type="button" size="sm" variant="link" onClick={refresh}>
              重试
            </Button>
          )}
        </p>
      )}
      <form.Field name="text">
        {(field) => (
          <InputGroup className="rounded-xl">
            <InputGroupTextarea
              aria-label="消息"
              rows={1}
              maxLength={8000}
              placeholder={isTouch ? "向助手提问…" : "向助手提问…（Shift + Enter 换行）"}
              className="field-sizing-content max-h-[min(8rem,22dvh)] p-3"
              value={field.state.value}
              onChange={(e) => {
                field.handleChange(e.target.value);
                onDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  e.nativeEvent.keyCode !== 229
                ) {
                  e.preventDefault();
                  if (!disabledReason && field.state.value.trim()) void form.handleSubmit();
                }
              }}
            />
            {reference && (
              <InputGroupAddon align="block-start" className="min-w-0 pb-0">
                <div className="flex max-w-full items-center gap-2 rounded-2xl border bg-background p-1.5 text-foreground text-xs">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <FileText className="size-4" aria-hidden="true" />
                  </span>
                  <span role="status" className="min-w-0 truncate" title={reference.label}>
                    <span className="sr-only">已引用</span>
                    {reference.label}
                  </span>
                  <InputGroupButton
                    type="button"
                    size="icon-xs"
                    className="shrink-0 rounded-full"
                    aria-label="取消引用"
                    title="取消引用"
                    onClick={reference.onRemove}
                  >
                    <X className="size-3.5" />
                  </InputGroupButton>
                </div>
              </InputGroupAddon>
            )}
            <InputGroupAddon align="block-end">
              <div className="ml-auto flex items-center gap-1">
                <ChatUsage />
                {running ? (
                  <InputGroupButton
                    size="icon-sm"
                    variant="default"
                    className="ml-auto rounded-full"
                    aria-label="停止生成"
                    title="停止生成"
                    onClick={onStop}
                  >
                    <Square className="size-3 fill-current" />
                  </InputGroupButton>
                ) : (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <InputGroupButton
                          type="submit"
                          size="icon-sm"
                          variant="default"
                          className="ml-auto rounded-full aria-disabled:cursor-default aria-disabled:opacity-50"
                          aria-label="发送"
                          disabled={Boolean(disabledReason) || !field.state.value.trim()}
                          focusableWhenDisabled
                        >
                          <ArrowUp />
                        </InputGroupButton>
                      }
                    />
                    <TooltipContent sideOffset={4}>
                      {disabledReason ?? (field.state.value.trim() ? "发送" : "请输入消息后发送")}
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </InputGroupAddon>
          </InputGroup>
        )}
      </form.Field>
    </form>
  );
}
