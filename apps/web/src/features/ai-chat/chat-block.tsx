import type { ChatBlock } from "@xpense/shared";
import { useState } from "react";
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
export type ChatReference = { snapshotId: string; ordinal: number };
export type ChatSelection = { reference: ChatReference; label: string };
type Props = { block: ChatBlock; onSelect: (value: ChatSelection) => void };

function ResultRows({
  block,
  onSelect,
}: {
  block: Extract<ChatBlock, { type: "choice" | "table" }>;
  onSelect: Props["onSelect"];
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const rows =
    block.type === "choice"
      ? block.options.map(({ ordinal, label }) => ({ ordinal, cells: [label] }))
      : block.rows.map((cells, i) => ({ cells, ordinal: i + 1 }));
  const filtered = rows.filter((row) =>
    row.cells.join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const visible = filtered.slice(page * 5, page * 5 + 5);
  const { snapshotId } = block;
  function select({ ordinal, cells }: (typeof rows)[number]) {
    if (!snapshotId) return;
    const label = cells
      .map((cell) => cell.trim())
      .filter(Boolean)
      .join(" · ");
    onSelect({ reference: { snapshotId, ordinal }, label: label || `第${ordinal}项` });
  }
  return (
    <>
      {(rows.length > 5 || (block.type === "table" && block.columns.length > 1)) && (
        <Input
          type="search"
          aria-label="搜索已保存结果"
          placeholder="搜索已保存结果"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
      )}
      {block.type === "choice" ? (
        <div className="flex flex-wrap gap-2">
          {visible.map((row) => (
            <Button key={row.ordinal} variant="outline" size="sm" onClick={() => select(row)}>
              {row.cells[0]}
            </Button>
          ))}
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {block.columns.map((c) => (
                <TableHead key={c}>{c}</TableHead>
              ))}
              {snapshotId && <TableHead className="w-px text-center">操作</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => (
              <TableRow key={row.ordinal}>
                {row.cells.map((cell, i) => (
                  <TableCell className="whitespace-normal break-all" key={block.columns[i]}>
                    {cell}
                  </TableCell>
                ))}
                {snapshotId && (
                  <TableCell>
                    <Button
                      variant="link"
                      size="sm"
                      aria-label={`引用第${row.ordinal}项`}
                      onClick={() => select(row)}
                    >
                      引用
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {!visible.length && <p>没有匹配的记录</p>}
      {filtered.length > 5 && (
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" disabled={!page} onClick={() => setPage(page - 1)}>
            上一页
          </Button>
          <span>
            {page + 1} / {Math.ceil(filtered.length / 5)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={(page + 1) * 5 >= filtered.length}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
    </>
  );
}

export function ChatBlockView({ block, onSelect }: Props) {
  return (
    <section className="my-2 min-w-0 space-y-2 rounded-lg border bg-card p-3 text-sm">
      {"queriedAt" in block && block.queriedAt && (
        <time className="text-muted-foreground text-xs" dateTime={block.queriedAt}>
          {new Date(block.queriedAt).toLocaleString()}
        </time>
      )}
      {"total" in block && block.total !== undefined && (
        <p>
          共 {block.total} 条{block.truncated && " · 仅保存部分结果"}
        </p>
      )}
      {(block.type === "table" || block.type === "choice") && (
        <ResultRows block={block} onSelect={onSelect} />
      )}
      {"fields" in block && (
        <dl>
          {block.fields.map(({ label, value }) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {"message" in block && <p>{block.message}</p>}
      {block.type === "chart" && (
        <ResponsiveContainer width="100%" height={180}>
          {block.kind === "bar" ? (
            <BarChart data={block.points}>
              <XAxis dataKey="label" />
              <Bar dataKey="value" fill="var(--chart-1)" />
              <Tooltip />
            </BarChart>
          ) : block.kind === "pie" ? (
            <PieChart>
              <Pie
                data={block.points.map((p, i) => ({ ...p, fill: `var(--chart-${(i % 5) + 1})` }))}
                nameKey="label"
                dataKey="value"
              />
              <Tooltip />
            </PieChart>
          ) : (
            <LineChart data={block.points}>
              <XAxis dataKey="label" />
              <Line dataKey="value" stroke="var(--chart-1)" />
              <Tooltip />
            </LineChart>
          )}
        </ResponsiveContainer>
      )}
    </section>
  );
}
