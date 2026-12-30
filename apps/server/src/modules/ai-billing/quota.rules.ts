export type QuotaInput = {
  orgLimit: bigint;
  orgUsed: bigint;
  used: bigint;
  platformCap: bigint | null;
  longTerm: bigint | null;
  temporary: bigint | null;
};
export type QuotaView = {
  effective: bigint | null;
  personalRemaining: bigint | null;
  orgRemaining: bigint;
  basis: "organization" | "personal";
};
function remaining(limit: bigint, used: bigint) {
  return limit > used ? limit - used : 0n;
}
export function effectiveQuota(input: QuotaInput): QuotaView {
  const configured = input.temporary ?? input.longTerm;
  const cap = input.platformCap;
  const effective = cap !== null && (configured === null || cap < configured) ? cap : configured;
  return {
    effective,
    personalRemaining: effective === null ? null : remaining(effective, input.used),
    orgRemaining: remaining(input.orgLimit, input.orgUsed),
    basis: effective === null ? "organization" : "personal",
  };
}
export type MemberQuota = {
  userId: string;
  username: string;
  periodId: string;
  version: number;
  platformCap: string | null;
  longTerm: string | null;
  temporary: string | null;
  used: string;
  orgUsed: string;
  orgLimit: string;
  effective: string | null;
  personalRemaining: string | null;
  orgRemaining: string;
};
export function quotaView(
  member: Omit<MemberQuota, "effective" | "personalRemaining" | "orgRemaining">,
): MemberQuota {
  const { used, orgUsed, orgLimit, platformCap, longTerm, temporary } = member;
  const view = effectiveQuota({
    used: BigInt(used),
    orgUsed: BigInt(orgUsed),
    orgLimit: BigInt(orgLimit),
    platformCap: platformCap === null ? null : BigInt(platformCap),
    longTerm: longTerm === null ? null : BigInt(longTerm),
    temporary: temporary === null ? null : BigInt(temporary),
  });
  return {
    ...member,
    effective: view.effective?.toString() ?? null,
    personalRemaining: view.personalRemaining?.toString() ?? null,
    orgRemaining: String(view.orgRemaining),
  };
}
export type MemberChange = {
  limit: string | null;
  duration: "longTerm" | "temporary";
  keepTemporary: boolean;
  remark?: string;
};
export function propose(before: MemberQuota, change: MemberChange) {
  const { duration, limit, keepTemporary } = change;
  const reason =
    limit !== null && before.platformCap !== null && BigInt(limit) > BigInt(before.platformCap)
      ? "超过平台上限"
      : null;
  const after = quotaView({
    ...before,
    version: before.version + 1,
    longTerm: duration === "longTerm" ? limit : before.longTerm,
    temporary: duration === "temporary" ? limit : keepTemporary ? before.temporary : null,
  });
  return { before, after, reason };
}
