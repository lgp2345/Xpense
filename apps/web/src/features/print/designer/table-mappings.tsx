import {
  type ColumnBinding,
  diffBindings,
  type FieldBindings,
  type PrintComponent,
  type PrintDraft,
} from "@xpense/shared";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IssueList, type PanelProps } from "./field-reference";
import { FormulaColumn } from "./formula-column";

type Binding = FieldBindings["tables"][string];
const tablesOf = (d: PrintDraft) => d.template.schemas.flat().filter((c) => c.type === "table");
const headers = (c: PrintComponent) => (Array.isArray(c.head) ? c.head.map(String) : []);
const unique = (head: string[]) => head.length === new Set(head).size;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** 仅在能够识别原列时迁移其编码，歧义保留旧映射供核对。 */
export function reconcileDraft(
  before: PrintDraft,
  next: PrintDraft,
  indistinguishableEdit = false,
): PrintDraft {
  const tables = { ...next.fieldBindings.tables };
  const previous = tablesOf(before);
  const current = tablesOf(next);
  const removed = previous.filter((a) => !current.some((b) => b.name === a.name));
  const added = current.filter((b) => !previous.some((a) => a.name === b.name));
  const scene = before.sceneCode !== next.sceneCode;
  const changes = diffBindings(before, next);
  if (changes.some((i) => i.kind === "fatal")) return next;
  for (const c of current) {
    const a = previous.find((item) => item.name === c.name);
    if (!a) {
      const stale = tables[c.name];
      if (Object.hasOwn(tables, c.name) && stale) {
        tables[c.name] = { ...stale, needsConfirmation: true };
        continue;
      }
      const old = removed[0];
      if (
        old &&
        removed.length === 1 &&
        added.length === 1 &&
        !Object.hasOwn(tables, c.name) &&
        Object.hasOwn(tables, old.name) &&
        equal({ ...old, name: c.name }, c)
      ) {
        const orig = tables[old.name];
        if (orig) {
          tables[c.name] = { ...orig, needsConfirmation: true };
          delete tables[old.name];
        }
      }
      continue;
    }
    const binding = tables[c.name];
    if (!binding || binding.needsConfirmation || (!scene && equal(c, a) && !indistinguishableEdit))
      continue;
    const from = headers(a),
      to = headers(c);
    const changed = changes.some((i) => i.component === c.name);
    if (
      !unique(from) ||
      !unique(to) ||
      !equal(binding.confirmedHeaders, from) ||
      (scene && changed)
    ) {
      tables[c.name] = { ...binding, needsConfirmation: true };
      continue;
    }
    if (equal(from, to)) continue;
    if (!changed) {
      tables[c.name] = { ...binding, confirmedHeaders: to };
      continue;
    }
    const columns = to.map((title) => binding.columns[from.indexOf(title)] ?? "");
    tables[c.name] = {
      ...binding,
      columns,
      confirmedHeaders: to,
      needsConfirmation: columns.includes(""),
    };
  }
  return { ...next, fieldBindings: { tables }, isDefault: scene ? false : next.isDefault };
}
function Mapping({
  component,
  session,
  fields,
  issues,
}: PanelProps & { component: PrintComponent }) {
  const { draft, change } = session;
  const tables = draft.fieldBindings.tables;
  const name = component.name,
    head = headers(component);
  const id = useId();
  const tableIssues = issues.filter((issue) => !issue.column || issue.column > head.length);
  const sourceErrorId = tableIssues.length ? `${id}-source-error` : undefined;
  const binding = Object.hasOwn(tables, name) ? tables[name] : undefined;
  const choices = fields.filter((f) => f.type === "table");
  const source = choices.find((f) => f.code === binding?.dataSource);
  const locked = session.mode === "view";
  const [confirmed, setConfirmed] = useState<number[]>([]);
  function update(value: Binding) {
    change({ ...draft, fieldBindings: { tables: { ...tables, [name]: value } } });
  }
  const verify = binding?.needsConfirmation || !equal(head, binding?.confirmedHeaders);
  function choose(index: number, code: ColumnBinding) {
    if (!binding || !source) return;
    const columns = head.map((_, i) => (i === index ? code : (binding.columns[i] ?? "")));
    const checked = verify ? [...new Set([...confirmed, index])] : head.map((_, i) => i);
    const done =
      (!verify || checked.length === head.length) &&
      columns.every((k) => typeof k !== "string" || source.columns.some((f) => f.code === k));
    setConfirmed(checked);
    update({
      ...binding,
      columns,
      needsConfirmation: !done,
      confirmedHeaders: done ? head : binding.confirmedHeaders,
    });
  }
  return (
    <section className="space-y-3 border-t pt-3 text-sm">
      <h3 className="font-medium">{name}</h3>
      <Field>
        <FieldLabel>表格数据源</FieldLabel>
        <Select
          disabled={locked}
          value={source?.code ?? ""}
          onValueChange={(dataSource) => {
            setConfirmed([]);
            update({
              dataSource,
              columns: head.map(() => ""),
              confirmedHeaders: [],
              needsConfirmation: true,
            });
          }}
        >
          <SelectTrigger
            aria-label={`${name}数据源`}
            aria-describedby={sourceErrorId}
            aria-invalid={!!sourceErrorId}
            className="w-full"
          >
            <SelectValue placeholder={binding?.dataSource || "选择数据源"} />
          </SelectTrigger>
          <SelectContent>
            {choices.map((f) => (
              <SelectItem key={f.code} value={f.code}>
                {f.name} · {f.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError
          id={sourceErrorId}
          className="text-xs leading-5"
          errors={tableIssues.map(({ reason, column }) => ({
            message: column ? `第${column}列 · ${reason}` : reason,
          }))}
        />
      </Field>
      {binding && (
        <p className="text-muted-foreground break-words">
          上次确认顺序　{binding.confirmedHeaders.join(" / ") || "尚未确认"}
        </p>
      )}
      {head.map((title, i) => {
        const reasons = issues
          .filter((issue) => issue.column === i + 1)
          .map((issue) => issue.reason);
        const errorId = reasons.length ? `${id}-error-${i}` : undefined;
        const code = binding?.columns[i] ?? "";
        const kind = typeof code === "string" ? "field" : code.type;
        const valid = typeof code !== "string" || source?.columns.some((f) => f.code === code);
        const label = `第${i + 1}列 · ${title}`;
        function setKind(next: string) {
          if (!binding || kind === next) return;
          if (next === "field") choose(i, "");
          if (next === "constant") choose(i, { type: "constant", value: "" });
          if (next === "formula") {
            let n = i + 1;
            while (
              binding.columns.some(
                (c) => typeof c !== "string" && c.type === "formula" && c.code === `calc${n}`,
              )
            )
              n++;
            choose(i, {
              type: "formula",
              code: `calc${n}`,
              expression: typeof code === "string" && valid ? `{${code}}` : "",
              precision: null,
              emptyValue: "dash",
            });
          }
        }
        return (
          <FieldSet
            key={label}
            aria-label={label}
            aria-describedby={errorId}
            className={
              kind !== "formula" && verify && !locked
                ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
                : "block space-y-2"
            }
          >
            <div className="col-span-full flex items-center justify-between gap-2">
              <span className="min-w-0 break-words font-medium">{label}</span>
              <Select value={kind} disabled={!source || locked} onValueChange={setKind}>
                <SelectTrigger
                  size="sm"
                  aria-label={`${label}取值方式`}
                  className="shrink-0 text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="field">字段映射</SelectItem>
                  <SelectItem value="formula">自定义公式</SelectItem>
                  <SelectItem value="constant">固定内容</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {typeof code === "string" ? (
              <Select
                disabled={!source || locked}
                value={valid ? code : ""}
                onValueChange={(v) => choose(i, v)}
              >
                <SelectTrigger aria-label={label} className="w-full min-w-0">
                  <SelectValue className="truncate" placeholder={code || "请选择业务字段"} />
                </SelectTrigger>
                <SelectContent>
                  {source?.columns.map((f) => (
                    <SelectItem key={f.code} value={f.code}>
                      {f.name} · {f.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : code.type === "constant" ? (
              <Input
                aria-label={`${label}固定内容`}
                disabled={locked || !source}
                maxLength={2048}
                placeholder="输入每行显示的内容"
                value={code.value}
                onChange={(e) => choose(i, { ...code, value: e.target.value })}
              />
            ) : (
              binding && (
                <FormulaColumn
                  label={label}
                  index={i}
                  scene={draft.sceneCode}
                  reasons={reasons}
                  formula={code}
                  binding={binding}
                  fields={fields}
                  locked={locked || !source}
                  change={(value) => choose(i, value)}
                />
              )
            )}
            {verify && !locked && (
              <Button
                variant="outline"
                size="sm"
                className={kind !== "formula" ? "h-9" : undefined}
                disabled={!valid || confirmed.includes(i)}
                onClick={() => choose(i, code)}
              >
                {confirmed.includes(i) ? "已确认" : "确认"}
              </Button>
            )}
            <FieldError
              id={errorId}
              className="col-span-full text-xs leading-5"
              errors={reasons.map((message) => ({ message }))}
            />
          </FieldSet>
        );
      })}
    </section>
  );
}
export function TableMappings(props: PanelProps) {
  const {
    session: { draft, change, mode },
    issues,
  } = props;
  const components = tablesOf(draft);
  const remaining = issues.filter((issue) => !components.some((c) => c.name === issue.component));
  return (
    <div className="space-y-4 break-words">
      {!components.length && <p className="text-sm text-muted-foreground">画布中还没有表格</p>}
      {components.map((component) => (
        <Mapping
          {...props}
          issues={issues.filter((issue) => issue.component === component.name)}
          component={component}
          key={JSON.stringify([component, draft.sceneCode])}
        />
      ))}
      {Object.keys(draft.fieldBindings.tables)
        .filter((name) => !components.some((c) => c.name === name))
        .map((name) => (
          <Button
            key={name}
            variant="outline"
            disabled={mode === "view"}
            onClick={() => {
              const tables = { ...draft.fieldBindings.tables };
              delete tables[name];
              change({ ...draft, fieldBindings: { tables } });
            }}
          >
            移除失效映射 · {name}
          </Button>
        ))}
      {remaining.length > 0 && <IssueList issues={remaining} />}
    </div>
  );
}
