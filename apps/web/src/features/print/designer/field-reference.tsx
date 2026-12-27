import type { BindingIssue, FieldDef } from "@xpense/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DesignSession } from "./use-design-session";
export type PanelProps = { session: DesignSession; fields: FieldDef[]; issues: BindingIssue[] };
export function IssueList({ issues }: { issues: BindingIssue[] }) {
  return (
    <ul className="space-y-1 text-sm text-destructive break-words">
      {[
        ...new Set(
          issues.map((i) =>
            [i.component, i.column && `第${i.column}列`, i.reason].filter(Boolean).join(" · "),
          ),
        ),
      ].map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  );
}
export function FieldReference({ fields }: PanelProps) {
  const [query, filter] = useState("");
  const [message, setMessage] = useState("");
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`已复制 ${value}`);
    } catch {
      setMessage(`无法访问剪贴板，请手动复制 ${value}`);
    }
  }
  const result = fields.filter((f) =>
    (f.name + f.code).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="space-y-3 break-words text-sm">
      <p className="text-muted-foreground">
        开启 Editable 时把编码填入 Field
        Name。日期、时间、条码和选择类控件也可保留设计值。只读文本粘贴表达式，多变量文本的变量名需与占位符一致。表格请在列映射中选择数据源。
      </p>
      <Input
        aria-label="查找字段"
        placeholder="搜索名称或编码"
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      <p role="status">{message}</p>
      {!result.length && "没有匹配字段"}
      {result.map((f) => (
        <div key={f.code} className="space-y-1 border-b pb-3">
          <p className="font-medium">
            {f.name} <code className="text-xs">{f.code}</code>
          </p>
          <p className="text-muted-foreground">
            {f.type} {f.unit} · {f.description}
          </p>
          <p>示例　{f.example || "—"}</p>
          {f.type === "table" && <p>{f.columns.map((c) => `${c.name} (${c.code})`).join("、")}</p>}
          <div className="flex gap-1">
            <Button variant="outline" size="sm" onClick={() => void copy(f.code)}>
              复制编码
            </Button>
            {f.type !== "table" && (
              <Button variant="ghost" size="sm" onClick={() => void copy(`{${f.code}}`)}>
                复制表达式
              </Button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
