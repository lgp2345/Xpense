import { tokens } from "@/features/ai-chat/usage-format";
import type { Report } from "@/services/ai-billing-types";
import { BillingList, type Column, type ListProps } from "../billing-list";
import { reportSearch } from "../billing-search";
import { reportFields } from "./report-fields";
export function PlatformUsagePage(props: ListProps<ReturnType<typeof reportSearch>>) {
  const { from, to, pageSize } = props.search;
  function details(row: Report) {
    const params = new URLSearchParams({
      page: "1",
      pageSize: String(pageSize),
      scope: row.organizationId ? "organization" : "platform",
    });
    if (row.organizationId) params.set("organizationId", row.organizationId);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return (
      <a
        className="text-primary underline-offset-4 hover:underline"
        href={`/platform/ai/calls?${params}`}
      >
        查看调用
      </a>
    );
  }
  const columns: Column<Report>[] = [
    ["归属", (r) => r.organizationName ?? r.organizationId ?? "平台自用"],
    ["确认 Token", (r) => tokens(r.tokens)],
    ["调用次数", (r) => r.calls],
    ["已核算成本", (r) => r.calculatedCost ?? "—"],
    ["估算成本", (r) => r.estimatedCost ?? "—"],
    ["待核算", (r) => r.pendingCount],
    ["无法核算", (r) => r.unavailableCount],
    ["收款", (r) => r.receipts],
    ["退款", (r) => r.refunds],
    ["分摊收入", (r) => r.revenue],
    ["预估毛利", (r) => r.margin],
    ["毛利率", (r) => (r.marginRate === null ? "—" : `${r.marginRate}%`)],
    ["操作", details],
  ];
  return (
    <BillingList
      {...props}
      title="用量管理"
      platform
      resource="reports"
      fields={reportFields}
      parse={reportSearch}
      columns={columns}
      load={props.session.aiBillingApi.reports}
      dates
      note="按北京时间统计，单位为人民币元。平台自用独立核算。待核算或无法核算时，成本尚不完整。"
    />
  );
}
