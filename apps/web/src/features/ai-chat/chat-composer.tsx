import { useForm } from "@tanstack/react-form";
import { ArrowUp, Square } from "lucide-react";
import { z } from "zod";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const inputSchema = z.object({ text: z.string().trim().min(1).max(8000) });
type Props = {
  draft?: string;
  onDraft: (text: string) => void;
  disabledReason?: string;
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
};
export function ChatComposer({ draft, onDraft, disabledReason, running, onSend, onStop }: Props) {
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
      <form.Field name="text">
        {(field) => (
          <InputGroup className="rounded-xl bg-card">
            <InputGroupTextarea
              aria-label="消息"
              rows={1}
              maxLength={8000}
              placeholder="向助手提问…"
              className="field-sizing-content max-h-[min(8rem,22dvh)] min-h-14 px-3"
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
            <InputGroupAddon align="block-end" className="justify-between">
              <span className="text-xs font-normal">Shift + Enter 换行</span>
              {running ? (
                <InputGroupButton
                  size="icon-sm"
                  variant="default"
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
            </InputGroupAddon>
          </InputGroup>
        )}
      </form.Field>
    </form>
  );
}
