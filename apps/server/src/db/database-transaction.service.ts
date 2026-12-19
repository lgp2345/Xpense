import { Inject, Injectable } from "@nestjs/common";

import type { AppDb, AppDbTransaction } from "./db.module.js";
import { DB } from "./db.tokens.js";

const callbacks = new WeakMap<object, Array<() => void>>();
export function afterCommit(tx: AppDbTransaction, work: () => void) {
  const pending = callbacks.get(tx);
  if (!pending) throw new Error("缺少事务提交上下文");
  pending.push(work);
}
@Injectable()
export class DatabaseTransactionService {
  constructor(@Inject(DB) private readonly db: AppDb) {}

  run<T>(
    operation: (transaction: AppDbTransaction) => Promise<T>,
    parent?: AppDbTransaction,
  ): Promise<T> {
    if (parent) {
      if (!callbacks.has(parent)) throw new Error("需要有效的外层事务");
      return operation(parent);
    }
    const pending: Array<() => void> = [];
    return this.db
      .transaction(async (tx) => {
        callbacks.set(tx, pending);
        try {
          return await operation(tx);
        } finally {
          callbacks.delete(tx);
        }
      })
      .then((result) => {
        for (const work of pending) work();
        return result;
      });
  }
}
