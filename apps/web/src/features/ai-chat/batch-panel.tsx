import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatTaskPreview } from "@xpense/shared";
import { ChevronRight } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import type { AiChatApi } from "@/services/ai-chat-api";
import { AssetPreview, assetNames } from "./asset-preview";
import { Entitlement } from "./use-chat-entitlement";

export function BatchPanel({
  api,
  tasks,
  conversationId,
  prefix,
  onChange,
}: {
  api: AiChatApi["tasks"];
  tasks: ChatTaskPreview[];
  conversationId: string | null;
  prefix: string[];
  onChange: () => void;
}) {
  const { blocked } = useContext(Entitlement);
  const [checked, setChecked] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const batches = useQuery({
    queryKey: [...prefix, "batches", conversationId],
    queryFn: api.batches,
    retry: false,
    gcTime: 0,
    refetchInterval: (q) =>
      q.state.data?.some(
        (b) =>
          (conversationId === null || b.conversationId === conversationId) && b.status === "queued",
      )
        ? 4000
        : false,
  });
  const client = useQueryClient();
  const previous = useRef<string | null>(null);
  const progress = batches.data
    ?.filter((b) => conversationId === null || b.conversationId === conversationId)
    .map((b) => [b.id, b.status, b.cursor, b.failed].join(":"))
    .sort()
    .join("|");
  useEffect(() => {
    if (progress === undefined) return;
    const changed = previous.current !== null && previous.current !== progress;
    previous.current = progress;
    if (changed) {
      onChange();
      void client.invalidateQueries({ queryKey: [...prefix, "task-count"] });
    }
  }, [progress, client, onChange, prefix]);
  const eligible = tasks.filter(
    (t) =>
      t.status === "pending" &&
      (["space.create", "contract.draft", "bill.period"].includes(t.action) ||
        (["space.update", "property.update"].includes(t.action) &&
          "note" in t.values &&
          Object.keys(t.values).every((k) => ["id", "note", "context"].includes(k)))),
  );
  const key = (t: ChatTaskPreview) => `${t.id}:${t.revision}`;
  const selected = eligible.filter((t) => checked.includes(key(t)));
  async function send(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await work();
      setChecked([]);
      onChange();
      await batches.refetch();
    } catch {
      setMessage("操作结果未核实，请先刷新批次进度。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {conversationId && eligible.length > 1 && (
        <Collapsible className="rounded-md border p-2 text-sm">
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
            批量核对同类任务（已选 {selected.length} 项）
          </CollapsibleTrigger>
          <CollapsibleContent>
            {eligible.map((t) => (
              <Label key={key(t)} className="my-2 block border-b py-1 leading-normal">
                <span className="flex items-center gap-2">
                  <Checkbox
                    disabled={busy || Boolean(selected.length && selected[0]?.action !== t.action)}
                    checked={checked.includes(key(t))}
                    onCheckedChange={(next) =>
                      setChecked((current) =>
                        next ? [...current, key(t)] : current.filter((k) => k !== key(t)),
                      )
                    }
                  />
                  {assetNames[t.action as keyof typeof assetNames]} · 第 {t.revision} 版
                </span>
                <AssetPreview values={t.values} />
              </Label>
            ))}
            {blocked ? (
              <p role="status" className="text-warning">
                {blocked}
              </p>
            ) : (
              <Button
                size="sm"
                disabled={!selected.length || busy || !!message}
                onClick={() =>
                  void send(() =>
                    api.batch({
                      conversationId,
                      items: selected.map(({ id, revision }) => ({ id, revision })),
                    }),
                  )
                }
              >
                确认执行所选 {selected.length} 项
              </Button>
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
      {batches.data
        ?.filter((b) => conversationId === null || b.conversationId === conversationId)
        .map((b) => (
          <section aria-live="polite" className="my-2 rounded-md border p-2 text-sm" key={b.id}>
            {assetNames[b.action as keyof typeof assetNames]} ·{" "}
            {
              {
                queued: "排队或执行中",
                completed: "已结束",
                paused: "已暂停",
                cancelled: "已取消",
              }[b.status]
            }{" "}
            {b.cursor}/{b.total} · 失败 {b.failed}
            {(b.status === "queued" || b.status === "paused") && (
              <div>
                {([b.status === "queued" ? "pause" : "resume", "cancel"] as const).map(
                  (command) => (
                    <Button
                      variant="link"
                      disabled={busy}
                      key={command}
                      onClick={() => void send(() => api.control({ id: b.id, command }))}
                    >
                      {{ pause: "暂停", resume: "继续", cancel: "取消剩余" }[command]}
                    </Button>
                  ),
                )}
              </div>
            )}
          </section>
        ))}
      {(message ||
        batches.isError ||
        batches.data?.some(
          (b) => conversationId === null || b.conversationId === conversationId,
        )) && (
        <div>
          {message}
          <Button
            variant="link"
            onClick={async () => {
              onChange();
              if ((await batches.refetch()).isSuccess) setMessage("");
            }}
          >
            刷新批次进度
          </Button>
        </div>
      )}
    </>
  );
}
