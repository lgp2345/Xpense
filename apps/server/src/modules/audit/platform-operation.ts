import type { AppendAuditLogInput } from "./audit.types.js";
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
      roleIds: m.rolesFrom,
      permissionKeys: m.manageableBefore,
      status: disabled ? "active" : enabled ? "disabled" : m.statusFrom,
      amountMinor: revoked ? m.amountMinor : undefined,
      contractId: removed ? m.contractId : undefined,
    },
    after: removed
      ? undefined
      : {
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
