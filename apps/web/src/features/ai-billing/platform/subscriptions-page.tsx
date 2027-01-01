import { tokens } from "@/features/ai-chat/usage-format";
import type { Subscription } from "@/services/ai-billing-types";
import { BillingList, type Column, type ListProps } from "../billing-list";
import { subscriptionSearch } from "../billing-search";
import { moneyText } from "./money";
import { organizationField } from "./report-fields";
import { ServiceActions } from "./service-actions";

const statuses = { unopened: "未开通", active: "正常", paused: "已暂停", expired: "已到期" };
export function SubscriptionStatus({ row }: { row: Subscription }) {
  return (
    <span>
      {statuses[row.status]}
      {row.remainingDays !== null && row.remainingDays > 0 && row.remainingDays <= 7 && (
        <span className="ml-2 text-warning">{row.remainingDays} 天后到期</span>
      )}
    </span>
  );
}
export function SubscriptionsPage(props: ListProps<ReturnType<typeof subscriptionSearch>>) {
  const columns: Column<Subscription>[] = [
    ["组织", (r) => r.organizationName],
    ["服务状态", (r) => <SubscriptionStatus row={r} />],
    ["当前合约", (r) => (r.localStart ? `${r.localStart} 至 ${r.localEnd}` : "—")],
    ["服务到期日", (r) => r.expiresOn ?? "—"],
    ["月租（元）", (r) => moneyText(r.rentFen)],
    ["月额度（Token）", (r) => tokens(r.monthTokens)],
    ["操作", (r) => <ServiceActions row={r} session={props.session} />],
  ];
  return (
    <BillingList
      {...props}
      platform
      title="订阅管理"
      resource="subscriptions"
      load={props.session.aiBillingApi.subscriptions}
      columns={columns}
      parse={subscriptionSearch}
      fields={[organizationField, { key: "status", label: "服务状态", options: statuses }]}
      note="服务日期按组织时区计算，不含结束日。月租以人民币计，续费新约从原服务到期日起生效。"
    />
  );
}
