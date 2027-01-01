import { randomUUID } from "node:crypto";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDb } from "../../db/db.module.js";
import { organizations, users } from "../../db/schema/identity.js";
import { rentalTestDatabaseUrl } from "../../test/rental-postgres-corpus.js";
import { AuditRepository } from "../audit/audit.repository.js";
import { AuditService } from "../audit/audit.service.js";
import { CommandRepository } from "./command.repository.js";
import type { PurchaseDto } from "./dto/subscription.dto.js";
import { PaymentRepository } from "./payment.repository.js";
import { QuotaRepository } from "./quota.repository.js";
import { SubscriptionRepository } from "./subscription.repository.js";
import { SubscriptionService } from "./subscription.service.js";

export const billingTestUrl = rentalTestDatabaseUrl({ ...process.env, DATABASE_URL: undefined });
export const platform: SessionAuthContext = {
  userId: randomUUID(),
  accessScope: "platform",
  organizationId: null,
  isSuperAdmin: true,
  sessionId: randomUUID(),
  permissions: [],
};
export const open: PurchaseDto = {
  organizationId: randomUUID(),
  mode: "open",
  requestId: randomUUID(),
  expectedVersion: 0,
  startLocalDate: "2027-03-15",
  months: 3,
  rentFen: "9900",
  monthTokens: "5000000",
  paidFen: "27000",
  paidOn: "2027-03-15",
};
export async function setupBilling(db: AppDb) {
  await db.insert(users).values({
    id: platform.userId,
    username: "operator",
    passwordHash: "unused",
    isSuperAdmin: true,
  });
  await db
    .insert(organizations)
    .values({ id: open.organizationId, createdByUserId: platform.userId, name: "账期组织" });
}
export function billingServices(db: AppDb) {
  const txs = new DatabaseTransactionService(db),
    orders = new SubscriptionRepository(),
    audit = new AuditService(new AuditRepository(db)),
    commands = new CommandRepository(),
    payments = new PaymentRepository();
  return {
    txs,
    orders,
    audit,
    commands,
    payments,
    subscriptions: new SubscriptionService(
      txs,
      orders,
      commands,
      payments,
      audit,
      new QuotaRepository(),
    ),
  };
}
