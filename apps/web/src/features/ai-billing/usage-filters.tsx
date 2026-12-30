import { useForm, useStore } from "@tanstack/react-form";
import { type ReactNode, useId } from "react";
import { DateRangePicker } from "@/components/date-range-picker";
import {
  FilterActions,
  FilterFields,
  FilterPanel,
  useFilterSubmit,
} from "@/components/filter-panel";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PageQuery } from "@/services/ai-billing-types";

export type Filter = { key: string; label: string; options?: Record<string, string> };
export function UsageFilters<Q extends PageQuery>({
  fields,
  dates,
  actions,
  search,
  onChange,
  parse,
  onEdit,
}: {
  fields: Filter[];
  dates?: boolean;
  actions?: ReactNode;
  search: Q;
  onChange: (next: Q) => void;
  parse: (raw: unknown) => Q;
  onEdit?: () => void;
}) {
  const { sheet, submit } = useFilterSubmit(onChange);
  const id = useId();
  const form = useForm({
    defaultValues: Object.fromEntries(
      Object.entries(search as object).filter(([, value]) => typeof value === "string"),
    ) as Record<string, string>,
    onSubmit: ({ value }) => submit(parse({ ...value, page: 1, pageSize: search.pageSize })),
  });
  const draft = useStore(form.store, (s) => s.values);
  function edit(key: string, value: string) {
    onEdit?.();
    form.setFieldValue(key, value);
  }
  return (
    <FilterPanel sheet={sheet} actions={actions}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <FilterFields>
          {fields.map(({ key, label, options }) => (
            <Field key={key}>
              <FieldLabel htmlFor={id + key}>{label}</FieldLabel>
              {options ? (
                <Select value={draft[key] ?? ""} onValueChange={(value) => edit(key, value)}>
                  <SelectTrigger id={id + key} className="w-full">
                    <SelectValue placeholder="全部" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">全部</SelectItem>
                    {Object.entries(options).map(([key, label]) => (
                      <SelectItem key={key} value={key}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id={id + key}
                  maxLength={100}
                  value={draft[key] ?? ""}
                  onChange={(event) => edit(key, event.target.value)}
                />
              )}
            </Field>
          ))}
          {dates && (
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`${id}-range`}>日期范围</FieldLabel>
              <DateRangePicker
                id={`${id}-range`}
                aria-label="日期范围"
                value={{ from: draft.from || undefined, to: draft.to || undefined }}
                onChange={({ from, to }) => {
                  edit("from", from ?? "");
                  edit("to", to ?? "");
                }}
              />
            </Field>
          )}
          <FilterActions>
            <Button type="submit">查询</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onEdit?.();
                form.reset({});
                submit(parse({ pageSize: search.pageSize }));
              }}
            >
              重置
            </Button>
          </FilterActions>
        </FilterFields>
      </form>
    </FilterPanel>
  );
}
