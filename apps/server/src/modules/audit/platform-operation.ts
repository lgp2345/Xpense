import type { AppendAuditLogInput } from "./audit.types.js";

// 角色使用 From/To，菜单按字段提供 before/after。仅转发业务已记录的变更。
function fieldChanges(input: AppendAuditLogInput, side: "before" | "after") {
  const metadata = input.metadata ?? {};
  if (input.action === "role.updated")
    return side === "before"
      ? { name: metadata.nameFrom, description: metadata.descriptionFrom }
      : { name: metadata.nameTo, description: metadata.descriptionTo };
  if (input.action !== "menu.updated") return {};
  return Object.fromEntries(
    Object.entries(metadata).flatMap(([key, change]) =>
      change && typeof change === "object" && Object.hasOwn(change, side)
        ? [[key, Object.getOwnPropertyDescriptor(change, side)?.value]]
        : [],
    ),
  );
}

export function platformOperation(input: AppendAuditLogInput) {
  const m = input.metadata ?? {};
  const removed = input.action.endsWith(".deleted");
  const disabled = input.action === "member.disabled",
    enabled = input.action === "member.enabled";
  const revoked = input.action.endsWith("_revoked");
  const space: "platform" | "organization" =
    m.accessSource === "platform" || !input.organizationId ? "platform" : "organization";
  return {
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    actorUserId: input.actorUserId,
    organizationId: input.organizationId,
    space,
    requestId: input.requestId,
    before: {
      ...fieldChanges(input, "before"),
      roleIds: m.rolesFrom,
      permissionKeys: m.manageableBefore,
      status: disabled ? "active" : enabled ? "disabled" : m.statusFrom,
      amountMinor: revoked ? m.amountMinor : undefined,
      contractId: removed ? m.contractId : undefined,
    },
    after: removed
      ? undefined
      : {
          ...fieldChanges(input, "after"),
          roleIds: m.rolesTo,
          ownerUserIds: m.ownerUserIds,
          permissionKeys: m.manageableAfter ?? m.permissionKeys,
          status: disabled ? "disabled" : enabled ? "active" : m.statusTo,
          amountMinor: revoked ? undefined : m.amountMinor,
          currency: m.currency,
          contractId: m.contractId,
        },
  };
}
