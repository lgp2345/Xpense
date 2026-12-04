import type { PermissionKey } from "@xpense/shared";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { mergeChatReplyAccess, visibleReplyContent } from "./chat-reply-access.js";

it("keeps unrestricted and authorized replies, masking a mixed reply after revocation", () => {
  const viewer = { isSuperAdmin: false, permissions: ["rental_contracts:read" as const] };
  expect(visibleReplyContent(viewer, [], "旧消息")).toBe("旧消息");
  expect(visibleReplyContent(viewer, ["rental_contracts:read"], "合同")).toBe("合同");
  const keys = ["rental_contracts:read", "rental_bills:read"] as const;
  expect(visibleReplyContent(viewer, keys, "金额")).toBe("当前无权查看");
  expect(visibleReplyContent({ ...viewer, isSuperAdmin: true }, keys, "金额")).toBe("金额");
});

it("merges reply permissions without duplicates and keeps contact sensitivity sticky", () => {
  expect(
    mergeChatReplyAccess(
      { requiredPermissions: [], containsContact: false },
      { requiredPermissions: ["rental_contracts:read"], containsContact: true },
      {
        requiredPermissions: ["rental_bills:read", "rental_contracts:read"],
        containsContact: false,
      },
    ),
  ).toEqual({
    requiredPermissions: ["rental_contracts:read", "rental_bills:read"],
    containsContact: true,
  });
});

it.each([
  { requiredPermissions: [] as PermissionKey[] },
  { requiredPermissions: ["rental_contracts:read", "rental_bills:read"] as PermissionKey[] },
])("binds reply permission arrays as one typed SQL parameter: %j", async ({
  requiredPermissions,
}) => {
  let update: Record<string, unknown> | undefined;
  const db = {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        update = values;
        return {
          where: () => ({
            returning: async () => [{ id: "reply-1" }],
          }),
        };
      },
    }),
  };
  await new ChatGenerationRepository(db as never).recordReplyAccess("reply-1", {
    requiredPermissions: [...requiredPermissions],
    containsContact: false,
  });

  const query = new PgDialect().sqlToQuery(update?.requiredPermissions as never);
  expect(query.sql).toContain('unnest("chat_messages"."required_permissions" || $1::text[])');
  expect(query.sql).not.toContain("VALUES");
  expect(query.params).toEqual([requiredPermissions]);
});

it("writes selection atomically, preserves it when omitted, and clears it with null", async () => {
  const updates: Record<string, unknown>[] = [];
  const db = {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        updates.push(values);
        return { where: () => ({ returning: async () => [{ id: "reply-1" }] }) };
      },
    }),
  };
  const repository = new ChatGenerationRepository(db as never);
  const access = {
    requiredPermissions: ["rental_contracts:read" as const],
    containsContact: false,
  };
  const selection = { kind: "space", candidates: [{ id: "space-1", label: "A 栋 302" }] };

  await repository.recordReplyAccess("reply-1", access, selection);
  await repository.recordReplyAccess("reply-1", access);
  await repository.recordReplyAccess("reply-1", access, null);

  expect(updates).toHaveLength(3);
  expect(updates[0]).toMatchObject({
    requiredPermissions: expect.anything(),
    containsContact: expect.anything(),
    selection,
  });
  expect(updates[1]).not.toHaveProperty("selection");
  expect(updates[2]).toHaveProperty("selection", null);
});
