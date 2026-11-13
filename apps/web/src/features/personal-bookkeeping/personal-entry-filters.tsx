import { PERSONAL_CATEGORIES, type PersonalEntryKind, personalMonthBounds } from "@xpense/shared";
import { DatePickerInput } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PersonalBookkeepingSearch } from "./personal-bookkeeping-search";
export function PersonalEntryFilters({
  search,
  onChange,
}: {
  search: PersonalBookkeepingSearch;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  const change = (patch: Record<string, unknown>) => onChange({ ...patch, page: 1 });
  return (
    <section
      aria-label="流水筛选"
      className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5"
    >
      <div className="space-y-2">
        <Label htmlFor="summary-month">统计月份</Label>
        <Input
          id="summary-month"
          type="month"
          value={search.summaryMonth}
          onChange={(e) => {
            const month = e.target.value;
            try {
              change({
                summaryMonth: month,
                ...personalMonthBounds(month),
                originalEntryId: undefined,
              });
            } catch {
              /* 未完成月份输入不更新查询 */
            }
          }}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="date-from">开始日期</Label>
        <DatePickerInput
          id="date-from"
          value={search.dateFrom}
          onChange={(v) => change({ dateFrom: v ?? "", originalEntryId: undefined })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="date-to">结束日期</Label>
        <DatePickerInput
          id="date-to"
          value={search.dateTo}
          onChange={(v) => change({ dateTo: v ?? "", originalEntryId: undefined })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="entry-kind">类型</Label>
        <Select
          value={search.kind ?? "all"}
          onValueChange={(v) =>
            change({
              kind: v === "all" ? undefined : (v as PersonalEntryKind),
              categoryKey: undefined,
            })
          }
        >
          <SelectTrigger id="entry-kind" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部类型</SelectItem>
            <SelectItem value="income">收入</SelectItem>
            <SelectItem value="expense">支出</SelectItem>
            <SelectItem value="refund">退款</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="entry-category">分类</Label>
        <Select
          value={search.categoryKey ?? "all"}
          onValueChange={(v) => change({ categoryKey: v === "all" ? undefined : v })}
        >
          <SelectTrigger id="entry-category" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部分类</SelectItem>
            {PERSONAL_CATEGORIES.filter(
              (c) =>
                !search.kind || c.kind === (search.kind === "refund" ? "expense" : search.kind),
            ).map((c) => (
              <SelectItem key={c.key} value={c.key}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {search.originalEntryId ? (
        <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-2 lg:col-span-5">
          <span>正在查看该笔消费的全部退款</span>
          <Button
            variant="outline"
            onClick={() =>
              change({
                originalEntryId: undefined,
                kind: undefined,
                ...personalMonthBounds(search.summaryMonth),
              })
            }
          >
            返回全部流水
          </Button>
        </div>
      ) : null}
    </section>
  );
}
