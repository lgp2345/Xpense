import { isDeepStrictEqual } from "node:util";
import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { aiCommands } from "../../db/schema/ai-subscription.js";

export function requirePlatform(auth: SessionAuthContext) {
  if (!auth.isSuperAdmin) throw new ForbiddenException("仅超级管理员可管理平台 AI 服务");
}
export function requireVersion(current: number, expected: number) {
  if (current !== expected) throw new ConflictException("记录已变更，请刷新后重试");
}

@Injectable()
export class CommandRepository {
  /** 权限须先复核。唯一键使并发重放等待原事务结束，失败时不留下半成品。 */
  async execute<T>(
    tx: AppDbTransaction,
    actorId: string,
    organizationId: string | null,
    action: string,
    dto: { requestId: string },
    work: () => Promise<T>,
  ): Promise<T> {
    const key = { actorId, organizationId, action, requestId: dto.requestId };
    const payload = JSON.parse(JSON.stringify(dto));
    const [inserted] = await tx
      .insert(aiCommands)
      .values({ ...key, payload })
      .onConflictDoNothing()
      .returning({ id: aiCommands.id });
    if (!inserted) {
      const [prior] = await tx
        .select({ result: aiCommands.result, payload: aiCommands.payload })
        .from(aiCommands)
        .where(
          and(
            eq(aiCommands.actorId, actorId),
            organizationId
              ? eq(aiCommands.organizationId, organizationId)
              : isNull(aiCommands.organizationId),
            eq(aiCommands.action, action),
            eq(aiCommands.requestId, dto.requestId),
          ),
        );
      if (!prior || !isDeepStrictEqual(prior.payload, payload))
        throw new ConflictException("请求号已用于其他内容");
      return prior.result as T;
    }
    const result = await work();
    await tx
      .update(aiCommands)
      .set({ result: result ?? null })
      .where(eq(aiCommands.id, inserted.id));
    return result;
  }
}
