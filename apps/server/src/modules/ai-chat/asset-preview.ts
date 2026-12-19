import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { ChatAssetAction } from "@xpense/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { rentalProperties, rentalTenants, rentalSpaces as spaces } from "../../db/schema.js";
import type { ContractReferenceService } from "../rental/contract-reference.service.js";
import { buildOrganizationWriteLockQuery } from "../rental/organization-write-lock.repository.js";
import { findBatchConflicts } from "../rental/rental.rules.js";
import type { RentalBatchSpaceItem } from "../rental/rental.types.js";
import { buildSpaceSiblingConflictCondition } from "../rental/spaces.queries.js";
import { allowedAssets, assetSchemas, assetValues } from "./asset-actions.js";
import { expandRooms, structure } from "./space-actions.js";

export async function prepareAssets(
  tx: AppDbTransaction,
  auth: SessionAuthContext,
  action: ChatAssetAction,
  input: Record<string, unknown>,
  refs: ContractReferenceService,
) {
  if (auth.accessScope !== "organization" || !allowedAssets(auth).includes(action))
    throw new ForbiddenException("没有当前组织操作权限");
  const values = assetValues(action, input);
  const org = auth.organizationId;
  await buildOrganizationWriteLockQuery(tx, org);
  const active = and(eq(spaces.organizationId, org), isNull(spaces.deletedAt));
  const unavailable = () => new NotFoundException("请重新选择当前组织的操作对象");
  async function checkSiblings(
    propertyId: string,
    parentId: string | null,
    items: readonly RentalBatchSpaceItem[],
    excludeId?: string,
  ) {
    if (findBatchConflicts(items).length) throw new ConflictException("同级空间名称或编号重复");
    const [existing] = await tx
      .select({ id: spaces.id })
      .from(spaces)
      .where(
        buildSpaceSiblingConflictCondition({
          organizationId: org,
          propertyId,
          parentId,
          names: items.map((i) => i.name),
          codes: items.flatMap((i) => (i.code ? [i.code] : [])),
          excludeId,
        }),
      )
      .limit(1);
    if (existing) throw new ConflictException("同级空间名称或编号已占用");
  }
  const context: Record<string, unknown> = {};
  let nodes: ReturnType<typeof structure> = [];
  if (action === "space.rooms") nodes = expandRooms(assetSchemas[action].parse(values));
  if (action === "space.create" || action === "space.rooms" || action === "space.batch") {
    const target = assetSchemas[action].parse(values);
    const [property] = await tx
      .select({ id: rentalProperties.id })
      .from(rentalProperties)
      .where(
        and(
          eq(rentalProperties.organizationId, org),
          eq(rentalProperties.id, target.propertyId),
          isNull(rentalProperties.deletedAt),
        ),
      );
    if (!property) throw unavailable();
    if (target.parentId) {
      const [parent] = await tx
        .select({ id: spaces.id })
        .from(spaces)
        .where(
          and(active, eq(spaces.propertyId, target.propertyId), eq(spaces.id, target.parentId)),
        );
      if (!parent) throw unavailable();
    }
    const items =
      "items" in target
        ? target.items
        : "name" in target
          ? [target]
          : nodes.filter((n) => n.parentId === null);
    await checkSiblings(target.propertyId, target.parentId ?? null, items);
  }
  if (action === "space.renumber") {
    const { items } = assetSchemas[action].parse(values);
    const ids = items.map((i) => i.id);
    const rows = await tx
      .select({
        id: spaces.id,
        name: spaces.name,
        code: spaces.code,
        propertyId: spaces.propertyId,
        parentId: spaces.parentId,
      })
      .from(spaces)
      .where(and(active, inArray(spaces.id, ids)))
      .orderBy(spaces.id);
    const first = rows[0];
    if (
      !first ||
      rows.length !== ids.length ||
      rows.some((r) => r.propertyId !== first.propertyId || r.parentId !== first.parentId)
    )
      throw unavailable();
    const conflicts = await tx
      .select({ id: spaces.id })
      .from(spaces)
      .where(
        and(
          active,
          eq(spaces.propertyId, first.propertyId),
          first.parentId ? eq(spaces.parentId, first.parentId) : isNull(spaces.parentId),
          inArray(
            spaces.code,
            items.map((i) => i.code),
          ),
        ),
      );
    if (conflicts.some((r) => !ids.includes(r.id))) throw new ConflictException("目标编号已占用");
    context.current = rows;
  }
  if (action === "property.copy") {
    const { sourceId } = assetSchemas[action].parse(values);
    const [source] = await tx
      .select({ name: rentalProperties.name })
      .from(rentalProperties)
      .where(
        and(
          eq(rentalProperties.id, sourceId),
          eq(rentalProperties.organizationId, org),
          isNull(rentalProperties.deletedAt),
        ),
      );
    if (!source) throw unavailable();
    context.source = source.name;
    nodes = structure(
      await tx
        .select()
        .from(spaces)
        .where(and(active, eq(spaces.propertyId, sourceId)))
        .orderBy(spaces.id)
        .limit(201),
    );
  }
  if (typeof values.id === "string") {
    const id = values.id;
    if (action.startsWith("space.")) {
      const [space] = await tx
        .select({
          name: spaces.name,
          code: spaces.code,
          propertyId: spaces.propertyId,
          parentId: spaces.parentId,
          isActive: spaces.isActive,
        })
        .from(spaces)
        .where(and(active, eq(spaces.id, id)));
      if (!space) throw unavailable();
      context.current = space;
      if (action === "space.status" && !values.isActive)
        await refs.assertSpaceCanDeactivate(org, space.propertyId, id, tx);
      if (action === "space.delete") await refs.assertSpaceCanDelete(org, space.propertyId, id, tx);
      if (action === "space.move") {
        const parent = assetSchemas[action].parse(values).parentId ?? null;
        let cursor: string | null = parent;
        for (let depth = 0; cursor; depth++) {
          if (cursor === id || depth >= 3) throw new ConflictException("不能形成环路或超过四层");
          const [node] = await tx
            .select({ parentId: spaces.parentId })
            .from(spaces)
            .where(and(active, eq(spaces.propertyId, space.propertyId), eq(spaces.id, cursor)));
          if (!node) throw unavailable();
          cursor = node.parentId;
        }
        await checkSiblings(space.propertyId, parent, [space], id);
        await refs.assertSpaceCanMove(org, space.propertyId, id, space.parentId, parent, tx);
      }
    } else {
      const t = action.startsWith("tenant.") ? rentalTenants : rentalProperties;
      const [row] = await tx
        .select({ name: t.name, isActive: t.isActive })
        .from(t)
        .where(and(eq(t.id, id), eq(t.organizationId, org), isNull(t.deletedAt)))
        .for("update");
      if (!row) throw unavailable();
      context.current = row;
      if (action === "property.status" && !values.isActive)
        await refs.assertPropertyCanDeactivate(org, id, tx);
    }
  }
  if (nodes.length) context.nodes = nodes;
  return { values, context, nodes };
}
