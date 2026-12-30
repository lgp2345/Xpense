import { ConflictException, Injectable } from "@nestjs/common";
import { and, count, desc, eq, lte, sql } from "drizzle-orm";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiPrices as p } from "../../db/schema/ai-price.js";
import { AuditService } from "../audit/audit.service.js";
import { CommandRepository, requirePlatform } from "./command.repository.js";
import { matchRate, type PriceInput } from "./price.rules.js";
@Injectable()
export class PriceService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly commands: CommandRepository,
    private readonly audit: AuditService,
  ) {}
  async match(tx: Tx, key: { provider: string; model: string }, at: Date) {
    const [row] = await tx
      .select()
      .from(p)
      .where(and(eq(p.provider, key.provider), eq(p.model, key.model), lte(p.effectiveAt, at)))
      .orderBy(desc(p.effectiveAt))
      .limit(1);
    return row ? { priceVersionId: row.id, rates: matchRate(row.terms, at) } : null;
  }
  create(auth: SessionAuthContext, dto: PriceInput & { requestId: string }) {
    requirePlatform(auth);
    return this.transactions.run((tx) =>
      this.commands.execute(tx, auth.userId, null, "price.create", dto, async () => {
        const { requestId, ...terms } = dto;
        const [row] = await tx
          .insert(p)
          .values({
            provider: terms.provider,
            model: terms.model,
            effectiveAt: new Date(terms.effectiveAt),
            actorId: auth.userId,
            terms,
          })
          .onConflictDoNothing()
          .returning();
        if (!row) throw new ConflictException("该时刻已有价格版本");
        await this.audit.appendRequired(
          {
            action: "ai.price.create",
            targetType: "ai_price",
            targetId: row.id,
            actorUserId: auth.userId,
            requestId,
            result: "succeeded",
          },
          tx,
        );
        return { id: row.id };
      }),
    );
  }
  list(
    auth: SessionAuthContext,
    q: { page: number; pageSize: number; provider?: string; model?: string },
  ) {
    requirePlatform(auth);
    return this.transactions.run(async (tx) => {
      const where = and(
        q.provider ? eq(p.provider, q.provider) : undefined,
        q.model ? eq(p.model, q.model) : undefined,
      );
      const [total] = await tx.select({ n: count() }).from(p).where(where);

      const rows = await tx
        .select({
          id: p.id,
          terms: p.terms,
          status: sql<string>`case when ${p.effectiveAt}>now() then 'future' when exists(select 1 from ai_prices newer where newer.provider=${p.provider} and newer.model=${p.model} and newer.effective_at>${p.effectiveAt} and newer.effective_at<=now()) then 'historical' else 'current' end`,
        })
        .from(p)
        .where(where)
        .orderBy(desc(p.effectiveAt), p.id)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize);
      return {
        ...q,
        total: total?.n ?? 0,
        items: rows.map(({ id, terms, status }) => ({ ...terms, id, status })),
      };
    });
  }
}
