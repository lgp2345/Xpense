import type { LogQuery, LogSummary, OperationQuery } from "@xpense/shared";
import { type ReactNode, useId, useState } from "react";
import { useStore } from "zustand";
import { DateRangePicker, type DateRangeValue } from "@/components/date-range-picker";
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
import type { WebSessionDependency } from "@/services/web-session";

export type LogOrganization = { id: string; name: string } | null;
export function useLogOrganization(session: WebSessionDependency) {
  return useStore(session.authStore, (s) =>
    s.accessScope === "organization" ? s.currentOrganization : null,
  );
}
export function organizationLabel(
  row: Pick<LogSummary, "organizationName" | "organizationId" | "space">,
) {
  return (
    row.organizationName ?? row.organizationId ?? (row.space === "platform" ? "平台空间" : "—")
  );
}
export function initialFilters(organization: LogOrganization) {
  return { page: 1, pageSize: 20, ...(organization ? { organizationId: organization.id } : {}) };
}
const identityFields = [
  ["userKeyword", "用户名/编号"],
  ["organizationKeyword", "组织名/编号"],
] as const;
const technicalFields = [
  ["traceId", "追踪编号"],
  ["requestId", "请求编号"],
  ...identityFields,
  ["route", "路由模板"],
  ["service", "服务或工具"],
  ["httpStatus", "HTTP 状态码"],
] as const;
const operationFields = [
  ...identityFields,
  ["action", "操作"],
  ["targetType", "对象类型"],
  ["targetId", "对象编号"],
] as const;

export function timeFilters(range: DateRangeValue) {
  // 选择器精确到秒，接口的结束边界不包含在结果中。
  return {
    ...(range.from ? { from: new Date(range.from).toISOString() } : {}),
    ...(range.to ? { to: new Date(Date.parse(range.to) + 1000).toISOString() } : {}),
  };
}
export function LogFilters({
  actions,
  title,
  organization,
  operations = false,
  pending,
  onSearch,
  onReset,
}: {
  actions: ReactNode;
  title: string;
  organization: LogOrganization;
  operations?: boolean;
  pending?: boolean;
  onSearch: (filters: Omit<LogQuery & OperationQuery, "page" | "pageSize">) => void;
  onReset: () => void;
}) {
  const { sheet, submit } = useFilterSubmit(onSearch, pending);
  const [range, setRange] = useState<DateRangeValue>({});
  const id = useId();
  const [choice, setChoice] = useState("all");
  const [draft, setDraft] = useState<Record<string, string>>({
    organizationKeyword: organization?.name ?? "",
  });
  const fields = operations ? operationFields : technicalFields;
  return (
    <FilterPanel sheet={sheet} actions={actions}>
      <form
        aria-label={`筛选${title}`}
        className="min-w-0"
        onReset={(event) => {
          event.preventDefault();
          setDraft({ organizationKeyword: organization?.name ?? "" });
          setChoice("all");
          setRange({});
          onReset();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const value = (key: string) => draft[key]?.trim() ?? "";
          const org = value("organizationKeyword");
          const status = value("httpStatus");
          submit({
            ...Object.fromEntries(
              fields
                .filter(
                  ([key]) => key !== "organizationKeyword" && key !== "httpStatus" && value(key),
                )
                .map(([key]) => [key, value(key)]),
            ),
            ...(status ? { httpStatus: Number(status) } : {}),
            ...(choice === "true" || choice === "false" ? { slow: choice === "true" } : {}),
            ...(choice === "succeeded" || choice === "failed" ? { result: choice } : {}),
            ...(organization && org === organization.name
              ? { organizationId: organization.id }
              : org
                ? { organizationKeyword: org }
                : {}),
            ...timeFilters(range),
          });
        }}
      >
        <FilterFields>
          {fields.map(([name, label]) => (
            <Field key={name}>
              <FieldLabel htmlFor={id + name}>{label}</FieldLabel>
              <Input
                id={id + name}
                name={name}
                type={name === "httpStatus" ? "number" : "text"}
                value={draft[name] ?? ""}
                onChange={(event) => setDraft({ ...draft, [name]: event.currentTarget.value })}
                maxLength={name.endsWith("Keyword") ? 256 : undefined}
              />
            </Field>
          ))}
          <Field>
            <FieldLabel htmlFor={`${id}choice`}>{operations ? "结果" : "耗时"}</FieldLabel>
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger id={`${id}choice`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value={operations ? "succeeded" : "true"}>
                  {operations ? "成功" : "仅慢调用"}
                </SelectItem>
                <SelectItem value={operations ? "failed" : "false"}>
                  {operations ? "失败" : "正常耗时"}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field className="md:col-span-2">
            <FieldLabel htmlFor={`${id}range`}>时间范围</FieldLabel>
            <div className="flex gap-2">
              <DateRangePicker
                id={`${id}range`}
                aria-label="时间范围"
                withTime
                value={range}
                onChange={setRange}
                placeholder="选择开始和结束时间"
                className="min-w-0 flex-1"
              />
              {(range.from || range.to) && (
                <Button
                  type="button"
                  variant="outline"
                  aria-label="清除时间范围"
                  onClick={() => setRange({})}
                >
                  清除
                </Button>
              )}
            </div>
          </Field>
          <FilterActions>
            <Button disabled={pending} type="submit">
              查询
            </Button>
            <Button disabled={pending} variant="outline" type="reset">
              重置
            </Button>
          </FilterActions>
        </FilterFields>
      </form>
    </FilterPanel>
  );
}
