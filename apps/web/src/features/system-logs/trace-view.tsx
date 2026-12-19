import type { LogTrace } from "@xpense/shared";
import { Button } from "@/components/ui/button";
import { layoutTrace } from "./trace-layout";
export function TraceView({
  trace,
  selected,
  onSelect,
}: {
  trace: LogTrace;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const rows = layoutTrace(trace.items);
  return (
    <section className="space-y-2">
      <h3 className="font-medium">调用链 · {rows.length} 个节点</h3>
      {(trace.truncated || rows.some((r) => r.partial)) && (
        <p className="text-sm text-muted-foreground">
          仅显示部分链路，节点可能已过期、未采集或超过显示上限。
        </p>
      )}
      <div className="overflow-x-auto">
        <div className="min-w-[30rem] space-y-2">
          {rows.map(({ node, depth, left, width }) => (
            <Button
              type="button"
              variant="ghost"
              key={node.id}
              aria-pressed={node.id === selected}
              onClick={() => onSelect(node.id)}
              className="grid h-auto w-full grid-cols-[minmax(0,1fr)_1fr_5rem] gap-2 p-2 text-left text-xs font-normal aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-ring"
            >
              <span className="truncate" style={{ paddingLeft: Math.min(depth, 5) * 12 }}>
                {node.category} {node.route ?? node.service}
              </span>
              <span className="relative h-4 rounded-sm bg-muted">
                <span
                  className={`absolute inset-y-1 min-w-px rounded-sm ${node.isError ? "bg-destructive" : "bg-primary"}`}
                  style={{ left: `${left}%`, width: `${width}%` }}
                />
              </span>
              <span className="text-right tabular-nums">{node.durationMs.toFixed(1)} ms</span>
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}
