import { z } from "zod";

const time = z.iso.datetime({ offset: true });
const text = z.string().trim().min(1).max(256);
export const detailSchema = z.strictObject({ id: z.uuid() });
export const traceSchema = z.strictObject({ traceId: z.uuid() });
/** 时间范围左闭右开，最多查询一年。 */
export const listSchema = z
  .strictObject({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    category: z.enum(["request", "http", "ai", "sql", "error"]).optional(),
    from: time.optional(),
    to: time.optional(),
    userId: z.uuid().optional(),
    organizationId: z.uuid().optional(),
    userKeyword: text.optional(),
    organizationKeyword: text.optional(),
    traceId: z.uuid().optional(),
    requestId: text.optional(),
    route: text.optional(),
    service: text.optional(),
    httpStatus: z.coerce.number().int().min(100).max(599).optional(),
    slow: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
  })
  .refine(
    ({ from, to }) =>
      !from ||
      !to ||
      (Date.parse(to) > Date.parse(from) && Date.parse(to) - Date.parse(from) <= 366 * 86400000),
  );
/** 操作审计独立分页，按操作人、目标和发生时间精确筛选。 */
export const operationSchema = z
  .strictObject({
    page: listSchema.shape.page,
    pageSize: listSchema.shape.pageSize,
    from: time.optional(),
    to: time.optional(),
    traceId: z.uuid().optional(),
    organizationId: z.uuid().optional(),
    userKeyword: text.optional(),
    organizationKeyword: text.optional(),
    actorUserId: z.uuid().optional(),
    action: text.optional(),
    targetType: text.optional(),
    targetId: text.optional(),
    result: z.enum(["succeeded", "failed"]).optional(),
  })
  .refine(({ from, to }) => !from || !to || Date.parse(from) < Date.parse(to));
