import type { RentalSpaceType } from "@xpense/shared";
import { sql } from "drizzle-orm";
import { rentalContractSpaces, rentalContracts } from "../../db/schema.js";
import { buildSpaceLiteralSearchPattern, buildSpaceTreeCte } from "./spaces.queries.js";
import type { RentalSpacePathNodeRecord } from "./spaces.repository.types.js";

export type AvailableSpacesInput = {
  propertyId?: string;
  keyword?: string;
  type?: RentalSpaceType;
  page: number;
  pageSize: number;
};

export type AvailableSpacesResult = {
  items: {
    id: string;
    propertyId: string;
    propertyName: string;
    name: string;
    code: string | null;
    type: RentalSpaceType;
    path: RentalSpacePathNodeRecord[];
  }[];
  total: number;
};

/** 复用四层空间树，先排除当前及将来合同占用的上下级，再跨房产分页。兄弟空间互不阻塞。 */
export function buildAvailableSpacesQuery(
  organizationId: string,
  input: AvailableSpacesInput,
  asOf: string,
) {
  const pattern = input.keyword && buildSpaceLiteralSearchPattern(input.keyword);
  return sql`
    ${buildSpaceTreeCte(organizationId, input.propertyId)},
    "occupied" AS (
      SELECT DISTINCT "tree"."id", "tree"."path_ids"
      FROM "space_tree" AS "tree"
      JOIN ${rentalContractSpaces} AS "link"
        ON "link"."space_id" = "tree"."id"
        AND "link"."organization_id" = ${organizationId}
        AND "link"."property_id" = "tree"."property_id"
      JOIN ${rentalContracts} AS "contract"
        ON "contract"."id" = "link"."contract_id"
        AND "contract"."organization_id" = ${organizationId}
        AND "contract"."property_id" = "tree"."property_id"
      WHERE "contract"."deleted_at" IS NULL
        AND "contract"."status" IN ('confirmed', 'terminated')
        AND "contract"."start_date" IS NOT NULL
        AND COALESCE("contract"."termination_date" + TIME '23:59:59', "contract"."end_date") >= ${asOf}::timestamp
    ),
    "blocked" AS (
      SELECT unnest("occupied"."path_ids") AS "id" FROM "occupied"
      UNION
      SELECT "tree"."id" FROM "space_tree" AS "tree"
      CROSS JOIN LATERAL unnest("tree"."path_ids") AS "ancestor"("id")
      JOIN "occupied" ON "occupied"."id" = "ancestor"."id"
    ),
    "available" AS (
      SELECT "tree"."property_id", "tree"."property_name", "tree"."path_order",
        "tree"."id", "tree"."name", "tree"."code", "tree"."type", "tree"."path"
      FROM "space_tree" AS "tree"
      WHERE "tree"."is_effectively_active" AND "tree"."is_rentable"
        AND NOT EXISTS (SELECT 1 FROM "blocked" WHERE "blocked"."id" = "tree"."id")
        ${input.type ? sql`AND "tree"."type" = ${input.type}` : sql``}
        ${pattern ? sql`AND ("tree"."name" ILIKE ${pattern} OR "tree"."code" ILIKE ${pattern} OR "tree"."property_name" ILIKE ${pattern})` : sql``}
    ),
    "page" AS (
      SELECT * FROM "available"
      ORDER BY "property_name", "property_id", "path_order", "id"
      LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}
    )
    SELECT (SELECT count(*)::int FROM "available") AS "total",
      COALESCE(jsonb_agg(jsonb_build_object(
        'id', "id", 'propertyId', "property_id", 'propertyName', "property_name",
        'name', "name", 'code', "code", 'type', "type", 'path', "path"
      ) ORDER BY "property_name", "property_id", "path_order", "id"), '[]'::jsonb) AS "items"
    FROM "page"
  `;
}
