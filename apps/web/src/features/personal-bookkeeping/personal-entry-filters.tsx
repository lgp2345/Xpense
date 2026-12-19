import {
  isPersonalCalendarDate,
  PERSONAL_CATEGORIES,
  type PersonalEntryKind,
  personalMonthBounds,
} from "@xpense/shared";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { DatePickerInput } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PersonalBookkeepingSearch } from "./personal-bookkeeping-search";

function SummaryMonth({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const [draft, setDraft] = useState<string>();
  const [year, setYear] = useState<number | null>(null);
  const selectedYear = Number(value.slice(0, 4));
  return (
    <div className="relative">
      <Input
        id="summary-month"
        className="pr-10 tabular-nums"
        placeholder="yyyy-MM"
        value={draft ?? value}
        onChange={(event) => {
          const month = event.target.value;
          setDraft(month);
          if (isPersonalCalendarDate(`${month}-01`) && month !== value) onChange(month);
        }}
        onBlur={() => setDraft(undefined)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setYear(selectedYear);
          }
        }}
      />
      <Popover open={year !== null} onOpenChange={(open) => setYear(open ? selectedYear : null)}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="absolute top-1/2 right-2 -translate-y-1/2"
              aria-label="选择统计月份"
            >
              <CalendarDays />
            </Button>
          }
        />
        <PopoverContent align="end" aria-label="选择统计月份" className="w-64 p-3">
          {year !== null && (
            <>
              <div className="mb-2 grid grid-cols-[auto_1fr_auto] items-center">
                {year > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="上一年"
                    onClick={() => setYear(year - 1)}
                  >
                    <ChevronLeft />
                  </Button>
                )}
                <span
                  aria-live="polite"
                  className="col-start-2 text-center text-sm font-medium tabular-nums"
                >
                  {year} 年
                </span>
                {year < 9999 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="下一年"
                    onClick={() => setYear(year + 1)}
                  >
                    <ChevronRight />
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {Array.from({ length: 12 }, (_, i) => {
                  const month = `${String(year).padStart(4, "0")}-${String(i + 1).padStart(2, "0")}`;
                  return (
                    <Button
                      key={month}
                      type="button"
                      variant={value === month ? "default" : "ghost"}
                      aria-pressed={value === month}
                      onClick={() => {
                        setYear(null);
                        if (month !== value) onChange(month);
                      }}
                    >
                      {i + 1}月
                    </Button>
                  );
                })}
              </div>
            </>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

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
        <SummaryMonth
          value={search.summaryMonth}
          onChange={(month) =>
            change({
              summaryMonth: month,
              ...personalMonthBounds(month),
              originalEntryId: undefined,
            })
          }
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
