import { Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { AppDbTransaction } from "../../db/db.module.js";
import {
  organizationMemberships as members,
  organizations,
  users,
} from "../../db/schema/identity.js";
import type { Payer } from "./payer.rules.js";

@Injectable()
export class EntitlementRepository {
  /** 在计费事务中复核身份启停。超级管理员可不具备普通成员关系。 */
  async hasAccess(tx: AppDbTransaction, userId: string, payer: Payer) {
    const active = and(eq(users.id, userId), eq(users.status, "active"));
    if (payer.kind === "platform") {
      const [row] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(active, eq(users.isSuperAdmin, true)));
      return !!row;
    }
    const [row] = await tx
      .select({ admin: users.isSuperAdmin, status: members.status })
      .from(users)
      .innerJoin(
        organizations,
        and(eq(organizations.id, payer.organizationId), eq(organizations.status, "active")),
      )
      .leftJoin(
        members,
        and(eq(members.organizationId, organizations.id), eq(members.userId, users.id)),
      )
      .where(active);
    return !!row && (row.admin || row.status === "active");
  }
}
