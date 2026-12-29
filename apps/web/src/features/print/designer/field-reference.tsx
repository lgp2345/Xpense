import type { BindingIssue, FieldDef } from "@xpense/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
export function FieldReference({ fields, session: { draft } }: PanelProps) {
  const examples = [
    { label: "金额相减", value: "{(receivableAmount - receivedAmount).toFixed(2)}" },
    { label: "条件判断", value: '{receivedAmount > 0 ? "有收款" : "未收款"}' },
  ];
  for (const { name, type } of draft.template.schemas.flat()) {
    if (type !== "table" || !/^\p{L}[\p{L}\p{N}_]*$/u.test(name)) continue;
    const binding = draft.fieldBindings.tables[name];
    if (!binding || binding.needsConfirmation) continue;
    binding.columns.forEach((column, index) => {
      if (typeof column === "string" || column.type !== "formula" || !column.code) return;
      examples.push({
        label: `${name} · ${column.code} 合计`,
        value: `{${name}.reduce((sum,row) => sum + Number(row[${index}] || 0), 0)${column.precision === null ? "" : `.toFixed(${column.precision})`}}`,
      });
    });
    const current = binding.columns.indexOf("currentReading"),
      previous = binding.columns.indexOf("previousReading"),
      amount = binding.columns.indexOf("amount");
    if (current >= 0 && previous >= 0)
      examples.push({
        label: `${name} · 读数差合计`,
        value: `{${name}.reduce((sum,row) => sum + Number(row[${current}] || 0) - Number(row[${previous}] || 0), 0)}`,
      });
    if (amount >= 0)
      examples.push({
        label: `${name} · 金额合计`,
        value: `{${name}.reduce((sum,row) => sum + Number(row[${amount}] || 0), 0).toFixed(2)}`,
      });
  }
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
      <Collapsible>
        <CollapsibleTrigger render={<Button variant="outline" size="sm" />}>
          只读文本公式示例
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-2 pt-2">
          <p className="text-xs leading-5 text-muted-foreground">
            取消文本组件的「可编辑的」，将公式粘贴到内容中，点击模拟预览查看结果。表格汇总按映射顺序从第
            0 列计数，调整列后请重新核对。
          </p>
          {examples.map(({ label, value }) => (
            <div key={label} className="space-y-1 rounded-md bg-muted/50 p-2">
              <div className="flex items-center justify-between gap-1">
                <span className="min-w-0 break-all text-xs font-medium">{label}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`复制${label}公式`}
                  onClick={() => void copy(value)}
                >
                  复制
                </Button>
              </div>
              <code className="block break-all text-xs leading-5">{value}</code>
            </div>
          ))}
        </CollapsibleContent>
      </Collapsible>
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
