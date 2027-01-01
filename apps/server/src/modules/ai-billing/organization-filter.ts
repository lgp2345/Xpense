import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { organizations } from "../../db/schema/identity.js";

/** 完整组织编号精确匹配，其他输入按名称片段查找，通配符按普通字符处理。 */
export function organizationFilter(keyword: string) {
  return z.uuid().safeParse(keyword).success
    ? eq(organizations.id, keyword)
    : sql`strpos(lower(${organizations.name}),lower(${keyword})) > 0`;
}
