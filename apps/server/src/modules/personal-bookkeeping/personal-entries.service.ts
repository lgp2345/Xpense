import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type {
  DeletePersonalEntryInput,
  PersonalCategoryKey,
  PersonalEntryInput,
  UpdatePersonalEntryInput,
} from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import type { ListPersonalEntriesDto } from "./dto/personal-entry-query.dto.js";
import { withPersonalBookkeepingErrors } from "./personal-bookkeeping-error.js";
import {
  PersonalEntriesRepository,
  type PersonalEntryRow,
  presentPersonalEntry,
} from "./personal-entries.repository.js";

const missing = () => new NotFoundException({ code: "NOT_FOUND", message: "记录不存在" });
const invalid = (message: string) =>
  new BadRequestException({ code: "VALIDATION_FAILED", message });

@Injectable()
export class PersonalEntriesService {
  constructor(
    private readonly entries: PersonalEntriesRepository,
    private readonly transactions: DatabaseTransactionService,
  ) {}
  list(context: SessionAuthContext, input: ListPersonalEntriesDto) {
    return withPersonalBookkeepingErrors(() => this.entries.list(context.userId, input));
  }
  create(context: SessionAuthContext, input: PersonalEntryInput) {
    return withPersonalBookkeepingErrors(() =>
      this.transactions.run((tx) => this.createInTransaction(context, input, tx)),
    );
  }
  async createInTransaction(
    context: SessionAuthContext,
    input: PersonalEntryInput,
    tx: AppDbTransaction,
  ) {
    let categoryKey: PersonalCategoryKey;
    if (input.kind === "refund") {
      const original = await this.entries.find(context.userId, input.originalEntryId, tx, true);
      if (!original) throw missing();
      if (original.kind !== "expense") throw invalid("只能关联支出记录");
      const refunded = await this.entries.refunded(context.userId, original.id, tx);
      if (BigInt(refunded) + BigInt(input.amountMinor) > BigInt(original.amountMinor))
        throw invalid("退款金额超过可退金额");
      categoryKey = original.categoryKey;
    } else categoryKey = input.categoryKey;
    const row = await this.entries.create(
      context.userId,
      {
        kind: input.kind,
        amountMinor: input.amountMinor,
        occurredOn: input.occurredOn,
        note: input.note?.trim() || null,
        categoryKey,
        originalEntryId: input.kind === "refund" ? input.originalEntryId : null,
      },
      tx,
    );
    return presentPersonalEntry(row);
  }
  update(context: SessionAuthContext, input: UpdatePersonalEntryInput) {
    return withPersonalBookkeepingErrors(() =>
      this.transactions.run((tx) => this.updateInTransaction(context, input, tx)),
    );
  }
  async updateInTransaction(
    context: SessionAuthContext,
    input: UpdatePersonalEntryInput,
    tx: AppDbTransaction,
  ) {
    const { row, original, refunded } = await this.lock(context.userId, input.id, tx);
    if ((row.kind === "refund") !== (input.kind === "refund"))
      throw invalid("退款不能与收入或支出互相转换");
    if (row.kind === "refund") {
      if (
        BigInt(refunded) - BigInt(row.amountMinor) + BigInt(input.amountMinor) >
        BigInt(original.amountMinor)
      )
        throw invalid("退款金额超过可退金额");
    } else if (refunded > 0) {
      if (input.kind !== row.kind || input.categoryKey !== row.categoryKey)
        throw invalid("存在有效退款，不能修改类型或分类");
      if (input.amountMinor < refunded) throw invalid("消费金额不能低于累计退款");
    }
    const updated = await this.entries.update(
      context.userId,
      input.id,
      {
        kind: input.kind,
        amountMinor: input.amountMinor,
        occurredOn: input.occurredOn,
        note: input.note?.trim() || null,
        categoryKey: input.kind === "refund" ? row.categoryKey : input.categoryKey,
        originalEntryId: row.originalEntryId,
      },
      tx,
    );
    if (!updated) throw missing();
    return presentPersonalEntry(updated, refunded);
  }
  delete(context: SessionAuthContext, input: DeletePersonalEntryInput) {
    return withPersonalBookkeepingErrors(() =>
      this.transactions.run((tx) => this.deleteInTransaction(context, input, tx)),
    );
  }
  async deleteInTransaction(
    context: SessionAuthContext,
    input: DeletePersonalEntryInput,
    tx: AppDbTransaction,
  ) {
    const { row, refunded } = await this.lock(context.userId, input.id, tx);
    if (row.kind === "expense" && refunded > 0) throw invalid("存在有效退款，不能删除原消费");
    const result = await this.entries.softDelete(context.userId, input.id, tx);
    if (!result) throw missing();
    return result;
  }
  async lockForEdit(context: SessionAuthContext, id: string, tx: AppDbTransaction) {
    const { row, refunded } = await this.lock(context.userId, id, tx);
    return presentPersonalEntry(row, refunded);
  }
  /** 退款先查不可变关联，再锁原消费，再重读并锁退款；所有写入使用相同顺序。 */
  private async lock(
    userId: string,
    id: string,
    tx: AppDbTransaction,
  ): Promise<{ row: PersonalEntryRow; original: PersonalEntryRow; refunded: number }> {
    const observed = await this.entries.find(userId, id, tx);
    if (!observed) throw missing();
    const originalId = observed.originalEntryId ?? observed.id;
    const original = await this.entries.find(userId, originalId, tx, true);
    if (!original) throw missing();
    const row =
      observed.kind === "refund" ? await this.entries.find(userId, id, tx, true) : original;
    if (!row) throw missing();
    const refunded = await this.entries.refunded(userId, original.id, tx);
    return { row, original, refunded };
  }
}
