import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { SystemLogsApi } from "@/services/system-logs-api";
import { TraceView } from "./trace-view";

function CopyText({ text, label }: { text: string; label: string }) {
  const [notice, setNotice] = useState("");
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setNotice("已复制");
          } catch {
            setNotice("复制失败，请手动复制页面内容");
          }
        }}
      >
        {label}
      </Button>
      <span role="status" className="ml-2 text-xs">
        {notice}
      </span>
    </>
  );
}
export function JsonDetail({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <section className="space-y-2">
      <CopyText text={text} label="复制详情" />
      <Collapsible defaultOpen>
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="aria-expanded:[&>svg]:rotate-90"
            />
          }
        >
          <ChevronRight aria-hidden />
          查看 JSON
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="mt-2 select-text whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs">
            {text}
          </pre>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
export function DetailSheet({ close, children }: { close: () => void; children: React.ReactNode }) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>日志详情</SheetTitle>
          <SheetDescription>仅展示采集时保留的字段</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-5 pb-8">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
export function LogDetailPanel({
  api,
  owner,
  id,
  traceId,
}: {
  api: Pick<SystemLogsApi, "trace" | "detail">;
  owner: string;
  id: string;
  traceId: string;
}) {
  const [selected, setSelected] = useState(id);
  const trace = useQuery({
    queryKey: ["system-logs", owner, "trace", traceId],
    queryFn: ({ signal }) => api.trace(traceId, signal),
    retry: false,
    gcTime: 0,
  });
  const detail = useQuery({
    queryKey: ["system-logs", owner, "detail", selected],
    queryFn: ({ signal }) => api.detail(selected, signal),
    retry: false,
    gcTime: 0,
    enabled: Boolean(selected),
  });
  return (
    <>
      <div className="space-y-2">
        <p className="select-text break-all font-mono text-xs">{traceId}</p>
        <CopyText key={traceId} text={traceId} label="复制追踪编号" />
      </div>
      {trace.data ? (
        <TraceView trace={trace.data} selected={selected} onSelect={setSelected} />
      ) : (
        <p>{trace.error?.message ?? "正在加载链路…"}</p>
      )}
      {detail.data ? (
        <>
          <p className="text-sm text-muted-foreground">
            disabled 表示已关闭，missing 表示未采集，truncated 为 true 表示已截断。
          </p>
          <JsonDetail key={selected} value={detail.data} />
        </>
      ) : (
        <p>{detail.error?.message ?? (selected ? "正在加载详情…" : "选择节点查看详情")}</p>
      )}
    </>
  );
}
