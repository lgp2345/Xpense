import {
  diffBindings,
  type FieldBindings,
  type PrintComponent,
  type PrintDraft,
} from "@xpense/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IssueList, type PanelProps } from "./field-reference";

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
function Mapping({ component, session, fields }: PanelProps & { component: PrintComponent }) {
  const { draft, change } = session;
  const tables = draft.fieldBindings.tables;
  const name = component.name,
    head = headers(component);
  const binding = Object.hasOwn(tables, name) ? tables[name] : undefined;
  const choices = fields.filter((f) => f.type === "table");
  const source = choices.find((f) => f.code === binding?.dataSource);
  const locked = session.mode === "view";
  const [confirmed, setConfirmed] = useState<number[]>([]);
  function update(value: Binding) {
    change({ ...draft, fieldBindings: { tables: { ...tables, [name]: value } } });
  }
  const verify = binding?.needsConfirmation || !equal(head, binding?.confirmedHeaders);
  function choose(index: number, code: string) {
    if (!binding || !source) return;
    const columns = head.map((_, i) => (i === index ? code : (binding.columns[i] ?? "")));
    const checked = [...new Set([...confirmed, index])];
    const done =
      (!verify || checked.length === head.length) &&
      columns.every((k) => source.columns.some((f) => f.code === k));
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
          <SelectTrigger aria-label={`${name}数据源`} className="w-full">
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
      </Field>
      {binding && (
        <p className="text-muted-foreground break-words">
          上次确认顺序　{binding.confirmedHeaders.join(" / ") || "尚未确认"}
        </p>
      )}
      {head.map((title, i) => {
        const code = binding?.columns[i] ?? "";
        const valid = source?.columns.some((f) => f.code === code);
        const label = `第${i + 1}列 · ${title}`;
        return (
          <Field key={label}>
            <FieldLabel>{label}</FieldLabel>
            <div className="flex gap-1">
              <Select
                disabled={!source || locked}
                value={valid ? code : ""}
                onValueChange={(v) => choose(i, v)}
              >
                <SelectTrigger aria-label={label} className="min-w-0 flex-1">
                  <SelectValue placeholder={code || "请选择业务字段"} />
                </SelectTrigger>
                <SelectContent>
                  {source?.columns.map((f) => (
                    <SelectItem key={f.code} value={f.code}>
                      {f.name} · {f.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {verify && !locked && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!valid || confirmed.includes(i)}
                  onClick={() => choose(i, code)}
                >
                  {confirmed.includes(i) ? "已确认" : "确认"}
                </Button>
              )}
            </div>
          </Field>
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
  return (
    <div className="space-y-4 break-words">
      <IssueList issues={issues} />
      {!components.length && <p className="text-sm text-muted-foreground">画布中还没有表格</p>}
      {components.map((component) => (
        <Mapping
          {...props}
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
    </div>
  );
}
