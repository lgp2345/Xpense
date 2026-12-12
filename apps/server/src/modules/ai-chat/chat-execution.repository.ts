import { ConflictException, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { AppDbTransaction } from "../../db/db.module.js";
import { chatExecutions as executions } from "../../db/schema/ai-chat-tasks.js";
import type { TaskRow } from "./chat-task.repository.js";

const receipt = {
  executionId: executions.id,
  resultId: executions.resultId,
  taskId: executions.taskId,
  revision: executions.revision,
};
@Injectable()
export class ChatExecutionRepository {
  async read(tx: AppDbTransaction, task: TaskRow) {
    const [row] = await tx
      .select(receipt)
      .from(executions)
      .where(
        and(
          eq(executions.taskId, task.id),
          eq(executions.revision, task.revision),
          eq(executions.ownerId, task.ownerId),
        ),
      );
    if (!row) throw new ConflictException("请核实任务执行结果");
    return row;
  }
  async record(tx: AppDbTransaction, task: TaskRow, requestId: string, resultId: string) {
    const [row] = await tx
      .insert(executions)
      .values({
        taskId: task.id,
        revision: task.revision,
        ownerId: task.ownerId,
        organizationId: task.organizationId,
        action: task.action,
        requestId,
        resultId,
      })
      .returning(receipt);
    if (!row) throw new ConflictException("保存执行凭证失败");
    return row;
  }
}
