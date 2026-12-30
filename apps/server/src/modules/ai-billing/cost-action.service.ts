import { Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiCostActions } from "../../db/schema/ai-cost-action.js";
import { aiModelCalls as c } from "../../db/schema/ai-usage.js";
import { normalizeUsage } from "../ai-chat/model-usage.js";
import { AuditService } from "../audit/audit.service.js";
import { CommandRepository, requirePlatform } from "./command.repository.js";
import { aiCommandSchema } from "./dto/ai-command.dto.js";
import { assessed } from "./metering.service.js";
import { PriceService } from "./price.service.js";
import { applyAssessment, type Call } from "./usage.repository.js";

const item = z.strictObject({ id: z.uuid(), version: z.int().nonnegative() });
const token = z
  .string()
  .regex(/^\d{1,18}$/)
  .optional();
const reason = z.string().trim().min(1).max(500);
export const closeSchema = aiCommandSchema.extend({ items: z.array(item).min(1).max(100), reason });
export const recalculateSchema = aiCommandSchema
  .extend({
    items: z
      .array(item.extend({ inputTokens: token, outputTokens: token, cacheHitTokens: token }))
      .min(1)
      .max(100),
    reason: reason.optional(),
  })
  .refine(
    (dto) =>
      dto.reason ||
      dto.items.every(
        (i) =>
          i.inputTokens === undefined &&
          i.outputTokens === undefined &&
          i.cacheHitTokens === undefined,
      ),
  );
type Batch = z.output<typeof recalculateSchema>;
type Item = Batch["items"][number];
@Injectable()
export class CostActionService {
  constructor(
    private readonly db: DatabaseTransactionService,
    private readonly commands: CommandRepository,
    private readonly prices: PriceService,
    private readonly audit: AuditService,
  ) {}
  async close(auth: SessionAuthContext, dto: z.output<typeof closeSchema>) {
    requirePlatform(auth);
    return this.execute(auth, closeSchema.parse(dto), "close");
  }
  async recalculate(auth: SessionAuthContext, dto: Batch) {
    requirePlatform(auth);
    return this.execute(auth, recalculateSchema.parse(dto), "recalculate");
  }
  private async supplement(tx: Tx, row: Call, i: Item) {
    const e = normalizeUsage({
      prompt_tokens: i.inputTokens ?? row.input,
      completion_tokens: i.outputTokens ?? row.output,
      prompt_cache_hit_tokens: i.cacheHitTokens ?? row.cacheHit,
      total_tokens: row.tokens,
    });
    if (
      e.reason === "invalid" ||
      (row.input !== null && row.input !== e.input) ||
      (row.output !== null && row.output !== e.output) ||
      (row.cacheHit !== null && row.cacheHit !== e.cacheHit)
    )
      return null;
    const price = row.rates ? null : await this.prices.match(tx, row, row.calledAt);
    return assessed({ ...row, ...price }, e);
  }
  private execute(auth: SessionAuthContext, dto: Batch, action: "close" | "recalculate") {
    const actorId = auth.userId,
      requestId = dto.requestId;
    return this.db.run((tx) =>
      this.commands.execute(tx, actorId, null, "cost." + action, dto, async () => {
        const items = [];
        for (const i of [...dto.items].sort((a, b) => a.id.localeCompare(b.id))) {
          const { id } = i;
          const [row] = await tx.select().from(c).where(eq(c.id, id)).for("update");
          if (!row || !row.endedAt || row.status !== "pending" || row.version !== i.version) {
            items.push({ id, updated: false, reason: "记录不存在、仍在执行或状态已变更" });
            continue;
          }
          const note = dto.reason ?? "按调用时间补价";
          const next =
            action === "close"
              ? { ...row, status: "unavailable" as const, cost: null, reason: "closed" }
              : await this.supplement(tx, row, i);
          if (
            !next ||
            (next.status === "pending" &&
              next.tokens === row.tokens &&
              next.input === row.input &&
              next.output === row.output &&
              next.cacheHit === row.cacheHit &&
              next.priceVersionId === row.priceVersionId)
          ) {
            items.push({
              id,
              updated: false,
              reason: next ? "仍缺少价格或凭据" : "凭据与已确认用量冲突",
            });
            continue;
          }
          await applyAssessment(tx, row, next);
          const result = {
            id,
            updated: true,
            version: row.version + 1,
            from: row.status,
            to: next.status,
            previousTokens: row.tokens?.toString() ?? null,
            cost: next.cost,
          };
          await tx.insert(aiCostActions).values({
            callId: id,
            actorId,
            action,
            reason: note,
            tokens: next.tokens,
            requestId,
            result,
          });
          await this.audit.appendRequired(
            {
              action: "ai.cost." + action,
              targetType: "ai_model_call",
              targetId: id,
              actorUserId: actorId,
              requestId,
              result: "succeeded",
            },
            tx,
          );
          items.push(result);
        }
        return { items };
      }),
    );
  }
}
