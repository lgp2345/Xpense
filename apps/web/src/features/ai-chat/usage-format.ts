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

/** 个人额度优先。服务端隐藏组织统计且未设个人额度时不显示使用率。 */
export function usageDisplay(summary: MyUsage) {
  const showOrg =
    summary.orgLimit !== null && summary.orgUsed !== null && summary.orgRemaining !== null;
  const personal = summary.limit !== null;
  const percent = personal
    ? usagePercent(summary.used, summary.limit)
    : showOrg
      ? usagePercent(summary.orgUsed, summary.orgLimit)
      : null;
  const rate = personal || showOrg ? `${personal ? "个人" : "组织"}使用率 ${percent ?? "—"}` : null;
  return { showOrg, percent, rate };
}
