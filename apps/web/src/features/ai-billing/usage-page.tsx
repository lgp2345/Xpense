import { notice, tokens } from "@/features/ai-chat/usage-format";
import { UsageTrend } from "@/features/ai-chat/usage-trend";
import type { UsageFilters, UsageRow } from "@/services/ai-billing-types";
import { BillingList, type Column, type ListProps } from "./billing-list";
import { usageSearch } from "./billing-search";
export const usageFields = [
  { key: "keyword", label: "成员姓名" },
  { key: "scope", label: "会话类型", options: { personal: "个人会话", organization: "组织会话" } },
];
const columns: Column<UsageRow>[] = [
  ["成员", (row) => row.name],
  ["消息次数", (row) => row.messages],
  ["消耗 Token", (row) => tokens(row.tokens)],
];
export function UsagePage(props: ListProps<UsageFilters>) {
  return (
    <BillingList
      {...props}
      title="用量概览"
      resource="usage"
      load={props.session.aiBillingApi.usage}
      fields={usageFields}
      dates
      columns={columns}
      parse={usageSearch}
      summary={({ summary, timezone }) => (
        <section className="space-y-4 rounded-lg border p-4">
          {notice(summary) && <p className="text-warning">{notice(summary)}</p>}
          <p>组织本期额度 · {timezone}</p>
          <dl className="grid grid-cols-3 gap-2 tabular-nums">
            {[
              ["总额", summary.orgLimit],
              ["已用", summary.orgUsed],
              ["剩余", summary.orgRemaining],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold break-all">{tokens(value ?? null)}</dd>
              </div>
            ))}
          </dl>
          <UsageTrend daily={summary.daily} />
        </section>
      )}
    />
  );
}
