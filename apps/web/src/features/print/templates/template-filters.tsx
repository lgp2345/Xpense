import { useForm, useStore } from "@tanstack/react-form";
import { type ListQuery, printScenes } from "@xpense/shared";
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
import { validateTemplateSearch } from "./template-search";

const filters = [
  ["moduleCode", "模块", [["rental_bills", "租赁账单"]]],
  ["sceneCode", "场景", printScenes().map((s) => [s.sceneCode, s.name] as const)],
  [
    "enabled",
    "状态",
    [
      ["true", "启用"],
      ["false", "停用"],
    ],
  ],
] as const;
export function TemplateFilters({
  search,
  apply,
  pending,
  compact = false,
}: {
  search: ListQuery;
  apply: (q: ListQuery) => void;
  pending: boolean;
  compact?: boolean;
}) {
  const fieldClass = compact
    ? "md:grid md:grid-cols-[4rem_minmax(0,1fr)] md:items-center"
    : undefined;
  const { sheet, submit } = useFilterSubmit(apply, pending);
  const initial = { page: 1, pageSize: search.pageSize };
  const defaults = { name: "", sceneCode: "all", moduleCode: "all", enabled: "all" };
  const form = useForm({
    defaultValues: {
      ...defaults,
      ...search,
      name: search.name ?? "",
      enabled: search.enabled?.toString() ?? "all",
    },
    onSubmit: ({ value }) => {
      const selected = Object.fromEntries(
        Object.entries(value)
          .map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])
          .filter(([k, v]) => v && !(k !== "name" && v === "all")),
      );
      submit(validateTemplateSearch({ ...selected, ...initial }));
    },
  });
  const values = useStore(form.store, (s) => s.values);
  return (
    <FilterPanel sheet={sheet}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <FilterFields className={compact ? "grid-cols-1 sm:grid-cols-1 lg:grid-cols-1" : undefined}>
          <Field className={fieldClass}>
            <FieldLabel htmlFor="printName">模板名称</FieldLabel>
            <Input
              id="printName"
              placeholder="搜索模板名称"
              value={values.name}
              onChange={(e) => form.setFieldValue("name", e.target.value)}
            />
          </Field>
          {filters.map(([key, label, items]) => (
            <Field key={key} className={fieldClass}>
              <FieldLabel htmlFor={key}>{label}</FieldLabel>
              <Select value={values[key]} onValueChange={(v) => form.setFieldValue(key, v)}>
                <SelectTrigger id={key} className="w-full">
                  <SelectValue className="truncate" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部{label}</SelectItem>
                  {items.map(([value, text]) => (
                    <SelectItem key={value} value={value}>
                      {text}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ))}
          <FilterActions>
            <Button type="submit" disabled={pending}>
              查询
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={pending}
              onClick={() => {
                form.reset({ ...defaults, ...initial });
                submit(initial);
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
