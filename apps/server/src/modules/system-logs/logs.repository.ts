import { Inject, Injectable } from "@nestjs/common";
import type {
  LogDetail,
  LogQuery,
  LogSummary,
  OperationDetail,
  OperationQuery,
  OperationSummary,
  PageResult,
} from "@xpense/shared";
import { and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDb } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { organizations, users } from "../../db/schema/identity.js";
import { operationLogs as op } from "../../db/schema/operation-logs.js";
import { systemLogDetails as details, systemLogs as t } from "../../db/schema/system-logs.js";

function summary(row: typeof t.$inferSelect): LogSummary {
  return {
    ...row,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}
const live = () => gt(t.expiresAt, sql`now()`);
@Injectable()
export class LogsRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  private identityFilters(
    q: Pick<LogQuery, "userKeyword" | "organizationKeyword">,
    userId: typeof t.userId | typeof op.actorUserId,
    organizationId: typeof t.organizationId | typeof op.organizationId,
  ) {
    const { userKeyword, organizationKeyword } = q;
    const filters = [];
    if (userKeyword)
      filters.push(
        z.uuid().safeParse(userKeyword).success
          ? eq(userId, userKeyword)
          : inArray(
              userId,
              this.db
                .select({ id: users.id })
                .from(users)
                .where(sql`strpos(lower(${users.username}), lower(${userKeyword})) > 0`),
            ),
      );
    if (organizationKeyword)
      filters.push(
        z.uuid().safeParse(organizationKeyword).success
          ? eq(organizationId, organizationKeyword)
          : inArray(
              organizationId,
              this.db
                .select({ id: organizations.id })
                .from(organizations)
                .where(
                  sql`strpos(lower(${organizations.name}), lower(${organizationKeyword})) > 0`,
                ),
            ),
      );
    return filters;
  }
  async list(q: LogQuery): Promise<PageResult<LogSummary>> {
    const filters = [live(), ...this.identityFilters(q, t.userId, t.organizationId)];
    if (q.category === "error") filters.push(eq(t.isError, true));
    else if (q.category === "ai") filters.push(inArray(t.category, ["ai", "tool"]));
    else if (q.category) filters.push(eq(t.category, q.category));
    if (q.from) filters.push(gte(t.startedAt, new Date(q.from)));
    if (q.to) filters.push(lt(t.startedAt, new Date(q.to)));
    for (const key of [
      "userId",
      "organizationId",
      "traceId",
      "requestId",
      "route",
      "service",
    ] as const)
      if (q[key]) filters.push(eq(t[key], q[key]));
    if (q.httpStatus !== undefined) filters.push(eq(t.httpStatus, q.httpStatus));
    if (q.slow !== undefined) filters.push(eq(t.isSlow, q.slow));
    const where = and(...filters);
    const [rows, counts] = await Promise.all([
      this.db
        .select({ ...getTableColumns(t), organizationName: organizations.name })
        .from(t)
        .leftJoin(organizations, eq(t.organizationId, organizations.id))
        .where(where)
        .orderBy(desc(t.startedAt), desc(t.id))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: count() }).from(t).where(where),
    ]);
    return {
      items: rows.map(summary),
      total: counts[0]?.total ?? 0,
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async detail(id: string): Promise<LogDetail | null> {
    const [row] = await this.db
      .select({ entry: t, payload: details.payload })
      .from(t)
      .leftJoin(details, eq(t.id, details.logId))
      .where(and(live(), eq(t.id, id)))
      .limit(1);
    return row ? { ...summary(row.entry), payload: row.payload } : null;
  }
  async trace(traceId: string) {
    const rows = await this.db
      .select()
      .from(t)
      .where(and(live(), eq(t.traceId, traceId)))
      .orderBy(asc(t.startedAt), asc(t.id))
      .limit(201);
    return rows.map(summary);
  }

  async operations(q: OperationQuery): Promise<PageResult<OperationSummary>> {
    const filters = [
      gt(op.expiresAt, sql`now()`),
      ...this.identityFilters(q, op.actorUserId, op.organizationId),
    ];
    for (const key of [
      "action",
      "actorUserId",
      "organizationId",
      "targetId",
      "targetType",
      "traceId",
      "result",
    ] as const) {
      const value = q[key];
      if (value) filters.push(eq(op[key], value));
    }
    if (q.from) filters.push(gte(op.createdAt, new Date(q.from)));
    if (q.to) filters.push(lt(op.createdAt, new Date(q.to)));
    const where = and(...filters);
    const { changes: _changes, ...columns } = getTableColumns(op);
    const [rows, counts] = await Promise.all([
      this.db
        .select({ ...columns, organizationName: organizations.name })
        .from(op)
        .leftJoin(organizations, eq(op.organizationId, organizations.id))
        .where(where)
        .orderBy(desc(op.createdAt), desc(op.id))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: count() }).from(op).where(where),
    ]);
    return {
      items: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      })),
      total: counts[0]?.total ?? 0,
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async operation(id: string): Promise<OperationDetail | null> {
    const [row] = await this.db
      .select()
      .from(op)
      .where(and(eq(op.id, id), gt(op.expiresAt, sql`now()`)))
      .limit(1);
    return row
      ? { ...row, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString() }
      : null;
  }
}
