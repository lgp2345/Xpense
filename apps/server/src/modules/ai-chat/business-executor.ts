import { isDeepStrictEqual } from "node:util";
import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import type { ChatBusinessAction } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { BillActions, isBill } from "./bill-actions.js";
import { allowedBusiness } from "./business-actions.js";
import { CashActions, isCash } from "./cash-actions.js";
import { ContractActions } from "./contract-actions.js";
@Injectable()
export class BusinessExecutor {
  constructor(
    private readonly contracts: ContractActions,
    private readonly bills: BillActions,
    private readonly cash?: CashActions,
  ) {}
  async prepare(
    auth: SessionAuthContext,
    action: ChatBusinessAction,
    values: Record<string, unknown>,
    tx: AppDbTransaction,
  ) {
    if (auth.accessScope !== "organization" || !allowedBusiness(auth).includes(action))
      throw new ForbiddenException("无权操作当前组织数据");
    if (isCash(action)) {
      if (!this.cash) throw new ConflictException("资金服务不可用");
      return this.cash.prepareCash(auth, action, values, tx);
    }
    const result = isBill(action)
      ? await this.bills.prepareBill(auth, action, values, tx)
      : await this.contracts.prepareContract(auth, action, values, tx);
    return {
      ...result,
      context: JSON.parse(JSON.stringify(result.context)) as Record<string, unknown>,
    };
  }
  async execute(
    auth: SessionAuthContext,
    action: ChatBusinessAction,
    values: Record<string, unknown>,
    tx: AppDbTransaction,
    key: string,
  ) {
    if (auth.accessScope !== "organization") throw new ForbiddenException("请选择组织");
    const { context, ...input } = values;
    const prepared = await this.prepare(auth, action, input, tx);
    if (!isDeepStrictEqual(context, prepared.context))
      throw new ConflictException("业务状态或金额已变化，请重新预览并确认");
    if (isCash(action)) {
      if (!this.cash) throw new ConflictException("资金服务不可用");
      return this.cash.execute(auth, action, input, tx, prepared.context, key);
    }
    if (isBill(action)) return this.bills.execute(auth, action, input, tx, prepared.context, key);
    return this.contracts.execute(auth, action, input, tx, prepared.context, key);
  }
}
