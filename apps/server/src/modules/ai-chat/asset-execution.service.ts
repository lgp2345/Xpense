import { ConflictException, Injectable } from "@nestjs/common";
import type { ChatAssetAction } from "@xpense/shared";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { createSpaceSchema } from "../rental/dto/create-space.dto.js";
import { PropertiesService } from "../rental/properties.service.js";
import { SpacesService } from "../rental/spaces.service.js";
import { TenantsService } from "../rental/tenants.service.js";
import { assetSchemas as schemas } from "./asset-actions.js";
import type { structure } from "./space-actions.js";
@Injectable()
export class AssetExecutionService {
  constructor(
    private readonly properties: PropertiesService,
    private readonly spaces: SpacesService,
    private readonly tenants: TenantsService,
  ) {}
  async execute(
    auth: AuthContext,
    action: ChatAssetAction,
    values: Record<string, unknown>,
    tx: AppDbTransaction,
    nodes: ReturnType<typeof structure>,
  ): Promise<string> {
    switch (action) {
      case "property.create": {
        const data = schemas[action].parse(values);
        return (await this.properties.create(auth, data, tx)).id;
      }
      case "property.update": {
        const data = schemas[action].parse(values);
        return (await this.properties.update(auth, data, tx)).id;
      }
      case "property.delete": {
        const data = schemas[action].parse(values);
        await this.properties.delete(auth, data, tx);
        return data.id;
      }
      case "property.status": {
        const data = schemas[action].parse(values);
        return (await this.properties.setStatus(auth, data, tx)).id;
      }
      case "space.create": {
        const data = schemas[action].parse(values);
        return (await this.spaces.create(auth, data, tx)).id;
      }
      case "space.update": {
        const data = schemas[action].parse(values);
        return (await this.spaces.update(auth, data, tx)).id;
      }
      case "space.delete": {
        const data = schemas[action].parse(values);
        await this.spaces.delete(auth, data, tx);
        return data.id;
      }
      case "space.status": {
        const data = schemas[action].parse(values);
        return (await this.spaces.setStatus(auth, data, tx)).id;
      }
      case "space.move": {
        const data = schemas[action].parse(values);
        return (await this.spaces.move(auth, data, tx)).id;
      }
      case "tenant.create": {
        const data = schemas[action].parse(values);
        return (await this.tenants.create(auth, data, tx)).id;
      }
      case "tenant.update": {
        const data = schemas[action].parse(values);
        return (await this.tenants.update(auth, data, tx)).id;
      }
      case "tenant.delete": {
        const data = schemas[action].parse(values);
        await this.tenants.delete(auth, data, tx);
        return data.id;
      }
      case "tenant.status": {
        const data = schemas[action].parse(values);
        return (await this.tenants.setStatus(auth, data, tx)).id;
      }
      case "space.batch": {
        const result = await this.spaces.batchCreate(auth, schemas[action].parse(values), tx);
        const id = result.ids[0];
        if (!id) throw new ConflictException("未生成空间");
        return id;
      }
      case "space.renumber": {
        const { items } = schemas[action].parse(values);
        const first = items[0];
        if (!first) throw new ConflictException("请先选择空间");
        // 先在同一组织写锁内释放本组旧编号，全部成功才提交，两阶段均经过领域策略。
        for (const { id } of items) await this.spaces.update(auth, { id, code: null }, tx);
        for (const item of items) await this.spaces.update(auth, item, tx);
        return first.id;
      }
      case "space.rooms":
      case "property.copy": {
        const target =
          action === "property.copy"
            ? {
                propertyId: (
                  await this.properties.create(auth, schemas[action].parse(values).property, tx)
                ).id,
                parentId: undefined,
              }
            : schemas[action].parse(values);
        const ids = new Map<string, string>();
        for (const node of nodes) {
          const parentId = node.parentId === null ? target.parentId : ids.get(node.parentId);
          if (node.parentId !== null && !parentId) throw new ConflictException("空间层级已变化");
          const data = createSpaceSchema.parse({
            propertyId: target.propertyId,
            parentId,
            name: node.name,
            type: node.type,
            isRentable: node.isRentable,
            code: node.code ?? undefined,
            sortOrder: node.sortOrder,
            customTypeName: node.customTypeName ?? undefined,
          });
          ids.set(node.id, (await this.spaces.create(auth, data, tx)).id);
        }
        return target.propertyId;
      }
    }
  }
}
