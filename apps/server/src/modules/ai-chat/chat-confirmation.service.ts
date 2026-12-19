import { isDeepStrictEqual } from "node:util";
import { ConflictException, Injectable } from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { PersonalEntriesService } from "../personal-bookkeeping/personal-entries.service.js";
import { ContractReferenceService } from "../rental/contract-reference.service.js";
import { isAsset } from "./asset-actions.js";
import { AssetExecutionService } from "./asset-execution.service.js";
import { prepareAssets } from "./asset-preview.js";
import { isBusiness } from "./business-actions.js";
import { BusinessExecutor } from "./business-executor.js";
import { ChatExecutionRepository } from "./chat-execution.repository.js";
import type { TaskRow } from "./chat-task.repository.js";
import { ChatTaskRepository } from "./chat-task.repository.js";
import type { ConfirmTaskDto } from "./dto/chat-task.dto.js";
import { executeEntry } from "./personal-entry-actions.js";

@Injectable()
export class ChatConfirmationService {
  constructor(
    private readonly tasks: ChatTaskRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly entries: PersonalEntriesService,
    private readonly executions: ChatExecutionRepository,
    private readonly assets?: AssetExecutionService,
    private readonly refs?: ContractReferenceService,
    private readonly business?: BusinessExecutor,
  ) {}
  private async execute(auth: SessionAuthContext, task: TaskRow, tx: AppDbTransaction) {
    if (isBusiness(task.action)) {
      if (
        !this.business ||
        auth.accessScope !== "organization" ||
        auth.organizationId !== task.organizationId
      )
        throw new ConflictException("当前组织不可执行");
      const id = await this.business.execute(auth, task.action, task.values, tx, task.id);
      return { id, previousValues: null };
    }
    if (!isAsset(task.action)) return executeEntry(this.entries, auth, task, tx);
    if (
      !this.refs ||
      !this.assets ||
      auth.accessScope !== "organization" ||
      auth.organizationId !== task.organizationId
    )
      throw new ConflictException("当前组织不可执行");
    const { context, ...input } = task.values;
    const prepared = await prepareAssets(tx, auth, task.action, input, this.refs);
    if (!isDeepStrictEqual(context, prepared.context))
      throw new ConflictException("操作对象已变化，请重新预览");
    const id = await this.assets.execute(auth, task.action, prepared.values, tx, prepared.nodes);
    return { id, previousValues: null };
  }
  confirm(auth: SessionAuthContext, input: ConfirmTaskDto, parent?: AppDbTransaction) {
    return this.transactions.run(async (tx) => {
      const task = await this.tasks.find(auth, input.id, tx);
      if (
        task.revision !== input.revision ||
        input.selected.length !== 1 ||
        input.selected[0] !== task.id
      )
        throw new ConflictException("确认内容已变更，请查看最新预览");
      if (task.status === "completed") return this.executions.read(tx, task);
      if (
        task.status !== (parent ? "queued" : "pending") ||
        (!parent && !task.conversationId) ||
        (!isBusiness(task.action) && !isAsset(task.action) && !task.action.startsWith("entry."))
      )
        throw new ConflictException("当前任务不可确认");
      const result = await this.execute(auth, task, tx);
      const receipt = await this.executions.record(tx, task, input.requestId, result.id);
      await this.tasks.update(tx, task, {
        previousValues: result.previousValues,
        status: "completed",
        finishedAt: new Date(),
      });
      return receipt;
    }, parent);
  }
}
