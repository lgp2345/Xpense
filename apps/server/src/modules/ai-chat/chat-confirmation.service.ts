import { ConflictException, Injectable } from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { createPersonalEntrySchema } from "../personal-bookkeeping/dto/personal-entry.dto.js";
import { PersonalEntriesService } from "../personal-bookkeeping/personal-entries.service.js";
import { ChatExecutionRepository } from "./chat-execution.repository.js";
import { ChatTaskRepository } from "./chat-task.repository.js";
import type { ConfirmTaskDto } from "./dto/chat-task.dto.js";

@Injectable()
export class ChatConfirmationService {
  constructor(
    private readonly tasks: ChatTaskRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly entries: PersonalEntriesService,
    private readonly executions: ChatExecutionRepository,
  ) {}
  confirm(auth: SessionAuthContext, input: ConfirmTaskDto) {
    return this.transactions.run(async (tx) => {
      const task = await this.tasks.find(auth, input.id, tx);
      if (
        task.revision !== input.revision ||
        input.selected.length !== 1 ||
        input.selected[0] !== task.id
      )
        throw new ConflictException("确认内容已变更，请查看最新预览");
      if (task.status === "completed") return this.executions.read(tx, task);
      if (task.status !== "pending" || !task.conversationId || task.action !== "entry.create")
        throw new ConflictException("当前任务不可确认");
      const parsed = createPersonalEntrySchema.safeParse(task.values);
      if (!parsed.success || parsed.data.kind !== "expense")
        throw new ConflictException("请检查支出信息");
      const result = await this.entries.createInTransaction(auth, parsed.data, tx);
      const receipt = await this.executions.record(tx, task, input.requestId, result.id);
      await this.tasks.update(tx, task, { status: "completed", finishedAt: new Date() });
      return receipt;
    });
  }
}
