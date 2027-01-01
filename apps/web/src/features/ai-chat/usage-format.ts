import type { MyUsage, Pool } from "@/services/ai-billing-types";

export function usagePercent(used: string | null, limit: string | null) {
  if (used === null || limit === null || BigInt(limit) === 0n) return null;
  const value = (BigInt(used) * 10000n + BigInt(limit) / 2n) / BigInt(limit);
  const tail = String(value % 100n)
    .padStart(2, "0")
    .replace(/0+$/, "");
  return `${value / 100n}${tail ? `.${tail}` : ""}%`;
}
export function tokens(value: string | null) {
  return value === null ? "—" : BigInt(value).toLocaleString("zh-CN");
}
export function notice({ status, daysRemaining }: Pick<Pool, "status" | "daysRemaining">) {
  if (status === "active")
    return daysRemaining !== null && daysRemaining <= 7
      ? `AI 服务将在 ${daysRemaining} 天后到期`
      : undefined;
  return { unopened: "组织尚未开通 AI 服务", expired: "AI 服务已到期", paused: "AI 服务已暂停" }[
    status
  ];
}
export function displayTime(value: string, timeZone = "Asia/Shanghai") {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
    hour12: false,
  }).format(new Date(value));
}

/** 优先显示个人进度，无组织概览权限时仅使用服务端提供的共享百分比。 */
export function usageDisplay(summary: MyUsage) {
  const showOrg =
    summary.orgLimit !== null && summary.orgUsed !== null && summary.orgRemaining !== null;
  if (summary.limit !== null) {
    const percent = usagePercent(summary.used, summary.limit);
    return { showOrg, percent, rate: `个人使用率 ${percent ?? "—"}` };
  }
  if (showOrg) {
    const percent = usagePercent(summary.orgUsed, summary.orgLimit);
    return { showOrg, percent, rate: `组织使用率 ${percent ?? "—"}` };
  }
  const percent = summary.sharedUsagePercent == null ? null : `${summary.sharedUsagePercent}%`;
  return { showOrg, percent, rate: percent && `共享额度使用率 ${percent}` };
}
