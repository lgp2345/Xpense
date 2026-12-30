import { Gauge } from "lucide-react";
import { type RefObject, useContext, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { MyUsage } from "@/services/ai-billing-types";
import { MyUsageSheet } from "./my-usage-sheet";
import { notice, tokens, usagePercent } from "./usage-format";
import { Entitlement } from "./use-chat-entitlement";

type Props = {
  summary: MyUsage;
  onOpen: () => void;
  trigger?: RefObject<HTMLButtonElement | null>;
};
export function UsageTrigger({ summary, onOpen, trigger }: Props) {
  const percent =
    summary.limit === null
      ? usagePercent(summary.orgUsed, summary.orgLimit)
      : usagePercent(summary.used, summary.limit);
  const fill = percent === null ? null : Math.min(100, Number.parseFloat(percent));
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            ref={trigger}
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="我的 AI 用量"
            onClick={onOpen}
          >
            {fill === null ? (
              <Gauge />
            ) : (
              <svg
                viewBox="0 0 20 20"
                className="size-5 -rotate-90"
                aria-hidden="true"
                fill="none"
                strokeWidth="2.5"
              >
                <circle cx="10" cy="10" r="8" className="stroke-muted" />
                <circle
                  cx="10"
                  cy="10"
                  r="8"
                  pathLength="100"
                  strokeDasharray={`${fill} 100`}
                  className={
                    fill >= 90
                      ? "stroke-destructive"
                      : fill >= 70
                        ? "stroke-warning"
                        : "stroke-primary"
                  }
                />
              </svg>
            )}
          </Button>
        }
      />
      <TooltipContent sideOffset={4}>
        <p>
          我的 AI 用量 · {summary.limit === null ? "组织" : "个人"}使用率 {percent ?? "—"}
        </p>
        <p>
          个人已用 {tokens(summary.used)} ·{" "}
          {summary.limit === null ? "共享组织额度" : `剩余 ${tokens(summary.remaining)}`}
        </p>
        <p>
          组织已用 {tokens(summary.orgUsed)} · 剩余 {tokens(summary.orgRemaining)}
        </p>
        {notice(summary)}
      </TooltipContent>
    </Tooltip>
  );
}

export function ChatUsage() {
  const { api, summary, scope } = useContext(Entitlement);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!api || !summary || !scope) return null;
  return (
    <>
      <UsageTrigger trigger={trigger} summary={summary} onOpen={() => setOpen(true)} />
      <MyUsageSheet
        trigger={trigger}
        open={open}
        onOpenChange={setOpen}
        api={api}
        current={summary}
        scope={scope}
      />
    </>
  );
}
