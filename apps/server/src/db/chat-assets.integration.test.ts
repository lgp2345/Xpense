import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../common/auth/session-auth-context.js";
import { AssetExecutionService } from "../modules/ai-chat/asset-execution.service.js";
import { ChatConfirmationService } from "../modules/ai-chat/chat-confirmation.service.js";
import { ChatExecutionRepository } from "../modules/ai-chat/chat-execution.repository.js";
import { ChatTaskRepository } from "../modules/ai-chat/chat-task.repository.js";
import { ChatTaskService } from "../modules/ai-chat/chat-task.service.js";
import { AuditRepository } from "../modules/audit/audit.repository.js";
import { AuditService } from "../modules/audit/audit.service.js";
import { PersonalEntriesRepository } from "../modules/personal-bookkeeping/personal-entries.repository.js";
import { PersonalEntriesService } from "../modules/personal-bookkeeping/personal-entries.service.js";
import { ContractReferenceService } from "../modules/rental/contract-reference.service.js";
import { ContractsRepository } from "../modules/rental/contracts.repository.js";
import { OrganizationWriteLockRepository } from "../modules/rental/organization-write-lock.repository.js";
import { PropertiesRepository } from "../modules/rental/properties.repository.js";
import { PropertiesPolicyService } from "../modules/rental/properties-policy.service.js";
import { SpacesRepository } from "../modules/rental/spaces.repository.js";
import { SpacesService } from "../modules/rental/spaces.service.js";
import { SpacesPolicyService } from "../modules/rental/spaces-policy.service.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { DatabaseTransactionService } from "./database-transaction.service.js";
import { chatExecutions } from "./schema/ai-chat-tasks.js";
import { chatConversations, organizations, rentalProperties, rentalSpaces } from "./schema.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)(
  "同级换号和凭证原子提交，撤权拒绝确认，失败后可重试且重复确认不再次换号",
  async () => {
    if (!url) throw Error("缺少隔离测试库");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const { db } = pg;
      const userId = randomUUID(),
        organizationId = randomUUID(),
        conversationId = randomUUID(),
        propertyId = randomUUID();
      const auth: SessionAuthContext = {
        userId,
        organizationId,
        sessionId: randomUUID(),
        accessScope: "organization",
        permissions: ["rental_spaces:read", "rental_spaces:update"],
        isSuperAdmin: false,
      };
      await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'chat-assets-test','unused')`;
      await db
        .insert(organizations)
        .values({ id: organizationId, name: "换号测试", createdByUserId: userId });
      await db
        .insert(chatConversations)
        .values({ id: conversationId, userId, organizationId, space: "organization" });
      const ownership = { organizationId, createdByUserId: userId, updatedByUserId: userId };
      await db.insert(rentalProperties).values({
        ...ownership,
        id: propertyId,
        name: "测试楼",
        type: "apartment_building",
        countryCode: "CN",
        addressLine: "测试路",
      });
      const a = randomUUID(),
        b = randomUUID();
      await db.insert(rentalSpaces).values(
        [
          { id: a, name: "甲", code: "101" },
          { id: b, name: "乙", code: "102" },
        ].map((item) => ({ ...ownership, propertyId, ...item, type: "room" as const })),
      );
      const codes = async () =>
        Object.fromEntries(
          (
            await db.select({ id: rentalSpaces.id, code: rentalSpaces.code }).from(rentalSpaces)
          ).map((row) => [row.id, row.code]),
        );
      const tx = new DatabaseTransactionService(db);
      const repo = new ChatTaskRepository(db);
      const entries = new PersonalEntriesService(new PersonalEntriesRepository(db), tx);
      const locks = new OrganizationWriteLockRepository(db);
      const properties = new PropertiesRepository(db);
      const spaces = new SpacesRepository(db);
      const policy = new SpacesPolicyService(spaces, properties, locks);
      const refs = new ContractReferenceService(
        new ContractsRepository(db),
        spaces,
        db,
        new PropertiesPolicyService(properties, locks),
        policy,
      );
      const service = new SpacesService(
        spaces,
        policy,
        new AuditService(new AuditRepository(db)),
        tx,
        refs,
      );
      const assets = new AssetExecutionService({} as never, service, {} as never);
      const tasks = new ChatTaskService(repo, tx, entries, refs);
      const executions = new ChatExecutionRepository();
      const confirmations = new ChatConfirmationService(
        repo,
        tx,
        entries,
        executions,
        { admit: vi.fn() } as never,
        assets,
        refs,
      );
      const task = await tasks.prepare(
        {
          conversationId,
          space: "organization",
          action: "space.renumber",
          values: {
            items: [
              { id: a, code: "102" },
              { id: b, code: "101" },
            ],
          },
        },
        auth,
      );
      const input = {
        id: task.id,
        revision: task.revision,
        selected: [task.id],
        requestId: randomUUID(),
      };
      const original = { [a]: "101", [b]: "102" };
      expect(await codes()).toMatchObject(original);
      await expect(
        confirmations.confirm({ ...auth, permissions: ["rental_spaces:read"] }, input),
      ).rejects.toMatchObject({ status: 404 });
      vi.spyOn(executions, "record").mockRejectedValueOnce(Error("凭证写入失败"));
      await expect(confirmations.confirm(auth, input)).rejects.toThrow("凭证写入失败");
      expect(await codes()).toMatchObject(original);
      expect(await tasks.detail(auth, task.id)).toMatchObject({ status: "pending" });
      expect(await db.select().from(chatExecutions)).toHaveLength(0);
      const receipt = await confirmations.confirm(auth, input);
      expect(await confirmations.confirm(auth, { ...input, requestId: randomUUID() })).toEqual(
        receipt,
      );
      expect(await codes()).toMatchObject({ [a]: "102", [b]: "101" });
      expect(await db.select().from(chatExecutions)).toHaveLength(1);
    });
  },
);
