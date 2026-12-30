import { randomUUID } from "node:crypto";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { AppDb } from "../../db/db.module.js";
import {
  organizationMemberships,
  refreshSessions,
  roles,
  users,
} from "../../db/schema/identity.js";
import { AccessRepository } from "../iam/access.repository.js";
import { AccessService } from "../iam/access.service.js";
import { QuotaRepository } from "./quota.repository.js";
import { QuotaService } from "./quota.service.js";
import { billingServices, open, platform, setupBilling } from "./subscription.test-fixture.js";

export async function quotaFixture(db: AppDb) {
  await setupBilling(db);
  const { organizationId } = open;
  const auth: AuthContext = { ...platform, organizationId };
  const roleId = randomUUID(),
    second = randomUUID(),
    third = randomUUID();
  const subjects = [auth.userId, second, third];
  await db
    .insert(users)
    .values([second, third].map((id) => ({ id, username: id, passwordHash: "unused" })));
  await db.insert(roles).values({ id: roleId, name: "管理员", key: "quota-admin", organizationId });
  await db
    .insert(organizationMemberships)
    .values(subjects.map((userId) => ({ userId, organizationId, roleId })));
  await db.insert(refreshSessions).values({
    id: auth.sessionId,
    userId: auth.userId,
    currentOrganizationId: organizationId,
    clientType: "web_pc",
    refreshTokenHash: "unused",
    expiresAt: new Date("2030-01-01"),
  });
  const services = billingServices(db);
  const { txs, orders, commands, audit, subscriptions } = services;
  const { periodId } = await subscriptions.purchase(platform, open);
  if (!periodId) throw Error("未生效");
  const access = new AccessService(new AccessRepository(db));
  const repo = new QuotaRepository();
  const quotas = new QuotaService(txs, orders, repo, commands, access, audit);
  return {
    ...services,
    access,
    repo,
    quotas,
    organizationId,
    auth,
    subjects,
    second,
    third,
    periodId,
  };
}
