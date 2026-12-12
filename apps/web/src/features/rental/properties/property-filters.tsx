import { useForm, useStore } from "@tanstack/react-form";
import type { RentalPropertyType } from "@xpense/shared";
import { useCallback, useEffect } from "react";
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
import type { ListRentalPropertiesQuery } from "../../../services/rental-api";

type PropertyFiltersProps = {
  search: ListRentalPropertiesQuery;
  pending?: boolean;
  onApply: (search: ListRentalPropertiesQuery) => void;
};

/** 房产筛选先维护草稿，仅在用户应用时改写 URL 查询状态。 */
export function PropertyFilters({ search, onApply, pending }: PropertyFiltersProps) {
  const { sheet, submit } = useFilterSubmit(onApply, pending);
  const form = useForm({ defaultValues: { draft: toDraft(search) } });
  const draft = useStore(form.store, (state) => state.values.draft);
  const setDraft = useCallback(
    (next: typeof draft | ((current: typeof draft) => typeof draft)) =>
      form.setFieldValue("draft", next),
    [form],
  );
  useEffect(() => setDraft(toDraft(search)), [search, setDraft]);
  function update<Key extends keyof typeof draft>(key: Key, value: (typeof draft)[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <FilterPanel sheet={sheet}>
      <FilterFields>
        <TextInput
          label="关键词"
          value={draft.keyword}
          onChange={(value) => update("keyword", value)}
        />
        <FilterSelect
          label="房产类型"
          value={draft.type}
          options={[
            ["all", "全部"],
            ["residential_unit", "住宅"],
            ["detached_house", "独栋住宅"],
            ["apartment_building", "公寓楼"],
            ["commercial_building", "商业楼"],
            ["complex", "园区"],
            ["shop", "商铺"],
            ["office", "办公"],
            ["warehouse", "仓储"],
            ["other", "其他"],
          ]}
          onChange={(value) => update("type", value as RentalPropertyType | "all")}
        />
        <FilterSelect
          label="状态"
          value={draft.isActive}
          options={[
            ["all", "全部"],
            ["active", "启用"],
            ["inactive", "停用"],
          ]}
          onChange={(value) => update("isActive", value as "all" | "active" | "inactive")}
        />
        <TextInput
          label="省份"
          value={draft.province}
          onChange={(value) => update("province", value)}
        />
        <TextInput label="城市" value={draft.city} onChange={(value) => update("city", value)} />
        <TextInput
          label="区县"
          value={draft.district}
          onChange={(value) => update("district", value)}
        />
        <FilterActions>
          <Button
            disabled={pending}
            onClick={() =>
              submit({
                ...(draft.keyword.trim() ? { keyword: draft.keyword.trim() } : {}),
                ...(draft.type !== "all" ? { type: draft.type } : {}),
                ...(draft.isActive === "all" ? {} : { isActive: draft.isActive === "active" }),
                ...(draft.province.trim() ? { province: draft.province.trim() } : {}),
                ...(draft.city.trim() ? { city: draft.city.trim() } : {}),
                ...(draft.district.trim() ? { district: draft.district.trim() } : {}),
                page: undefined,
                pageSize: search.pageSize ?? 20,
              })
            }
          >
            查询
          </Button>
          <Button
            type="button"
            disabled={pending}
            variant="outline"
            onClick={() => {
              setDraft(toDraft({}));
              onApply({ page: undefined, pageSize: search.pageSize ?? 20 });
            }}
          >
            重置
          </Button>
        </FilterActions>
      </FilterFields>
    </FilterPanel>
  );
}
function TextInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = `property-${label}`;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}
function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
function toDraft(search: ListRentalPropertiesQuery) {
  return {
    keyword: search.keyword ?? "",
    type: search.type ?? "all",
    isActive: search.isActive === undefined ? "all" : search.isActive ? "active" : "inactive",
    province: search.province ?? "",
    city: search.city ?? "",
    district: search.district ?? "",
  } as const;
}
