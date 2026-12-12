import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { ChatParameterOrigin, ChatTaskAction, ChatTaskPreview } from "@xpense/shared";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import {
  createPersonalEntrySchema,
  deletePersonalEntrySchema,
  personalCategorySchema,
  personalDateSchema,
  updatePersonalEntrySchema,
} from "../personal-bookkeeping/dto/personal-entry.dto.js";
import { ChatTaskRepository, type TaskRow } from "./chat-task.repository.js";
import { scopedOwner } from "./chat-tool-scope.js";
import type { PrepareInput, TaskPatch } from "./dto/chat-task.dto.js";

const amount = z.int().positive().max(Number.MAX_SAFE_INTEGER);
const entry = z
  .strictObject({
    kind: z.enum(["income", "expense", "refund"]),
    amountMinor: amount,
    occurredOn: personalDateSchema,
    categoryKey: personalCategorySchema,
    note: z.string().trim().max(500).nullable(),
  })
  .partial();
const drafts = {
  "entry.create": entry.extend({ originalEntryId: z.uuid().optional() }),
  "entry.update": entry.extend({ id: z.uuid().optional() }),
  "entry.delete": deletePersonalEntrySchema.partial(),
  "contract.create": z
    .strictObject({
      rentAmountMinor: amount,
      receivedMinor: z.int().nonnegative(),
      propertyId: z.uuid(),
      spaceId: z.uuid(),
      tenantId: z.uuid(),
    })
    .partial(),
};
const complete = {
  "entry.create": createPersonalEntrySchema,
  "entry.update": updatePersonalEntrySchema,
  "entry.delete": deletePersonalEntrySchema,
};
type Draft = Pick<ChatTaskPreview, "values" | "origins" | "status">;
export function buildDraft(
  action: ChatTaskAction,
  patch: Record<string, unknown>,
  previous?: Draft,
  source: ChatParameterOrigin = previous ? "edited" : "user",
): Draft {
  const parsed = drafts[action].safeParse(patch);
  if (!parsed.success || !Object.keys(parsed.data).length)
    throw new BadRequestException("请检查任务参数");
  const values: Record<string, unknown> = { ...previous?.values, ...parsed.data };
  const origins = { ...previous?.origins };
  for (const key of Object.keys(parsed.data)) origins[key] = source;
  if (action === "contract.create") {
    if (values.rentAmountMinor !== undefined) {
      values.dueMinor = values.rentAmountMinor;
      origins.dueMinor = "computed";
    }
    return { status: "draft", values, origins };
  }
  const valid = complete[action].safeParse(values);
  return { status: valid.success ? "pending" : "draft", values, origins };
}
export function draftExpired(row: Pick<TaskRow, "status" | "lastEditedAt">, now = new Date()) {
  return row.status === "draft" && now.getTime() - row.lastEditedAt.getTime() >= 7 * 86400000;
}
function preview(row: TaskRow): ChatTaskPreview {
  const { id, conversationId, action, revision, values, origins, lastEditedAt } = row;
  return {
    id,
    conversationId,
    action,
    revision,
    values,
    origins,
    lastEditedAt: lastEditedAt.toISOString(),
    status: draftExpired(row) ? "expired" : row.status,
  };
}
@Injectable()
export class ChatTaskService {
  constructor(
    private readonly repo: ChatTaskRepository,
    private readonly transactions: DatabaseTransactionService,
  ) {}
  prepare(input: PrepareInput, auth: SessionAuthContext, source: ChatParameterOrigin = "user") {
    const owner = scopedOwner(auth, input.space);
    if (
      input.action === "contract.create" &&
      (input.space !== "organization" ||
        (!auth.isSuperAdmin && !auth.permissions.includes("rental_contracts:create")))
    )
      throw new ForbiddenException("无权创建合同");
    return this.transactions.run(async (tx) => {
      const thread = await this.repo.source(tx, owner, input.conversationId);
      return preview(
        await this.repo.insert(tx, {
          ownerId: owner.userId,
          organizationId: thread.organizationId ?? thread.boundOrganizationId,
          conversationId: thread.id,
          action: input.action,
          ...buildDraft(input.action, input.values, undefined, source),
        }),
      );
    });
  }
  async list(auth: SessionAuthContext) {
    return (await this.repo.list(auth)).map(preview);
  }
  async detail(auth: SessionAuthContext, id: string) {
    return preview(await this.repo.find(auth, id));
  }
  updateDraft(auth: SessionAuthContext, patch: TaskPatch) {
    return this.transactions.run(async (tx) => {
      const row = await this.repo.find(auth, patch.id, tx);
      if (
        row.revision !== patch.revision ||
        draftExpired(row) ||
        !["draft", "pending"].includes(row.status)
      )
        throw new ConflictException("任务已变更或失效");
      const draft = buildDraft(row.action, patch.values, row);
      return preview(
        await this.repo.update(tx, row, {
          ...draft,
          revision: row.revision + 1,
          lastEditedAt: new Date(),
        }),
      );
    });
  }
}
