import { displayTime, tokens } from "@/features/ai-chat/usage-format";
import type { UsageDetail, UsageFilters } from "@/services/ai-billing-types";
import { BillingList, type Column, type ListProps } from "./billing-list";
import { usageSearch } from "./billing-search";
import { usageFields } from "./usage-page";
export function UsageDetailsPage(props: ListProps<UsageFilters>) {
  const columns: Column<UsageDetail & { timezone: string }>[] = [
    ["调用时间", (row) => displayTime(row.calledAt, row.timezone)],
    ["成员", (row) => row.name],
    ["会话类型", (row) => (row.scope === "personal" ? "个人会话" : "组织会话")],
    ["模型", (row) => row.model],
    ["确认 Token", (row) => tokens(row.tokens)],
  ];
  return (
    <BillingList
      {...props}
      title="使用明细"
      resource="usageDetails"
      fields={usageFields}
      dates
      columns={columns}
      parse={usageSearch}
      note="时间按组织时区显示。超过保留期限的调用明细可能已清理，已确认的用量仍计入汇总。"
      load={async (q, signal) => {
        const data = await props.session.aiBillingApi.usageDetails(q, signal);
        return { ...data, items: data.items.map((row) => ({ ...row, timezone: data.timezone })) };
      }}
    />
  );
}
