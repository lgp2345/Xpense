import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ChatBusinessAction } from "@xpense/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { rentalContracts as c, rentalContractSpaces as spaces } from "../../db/schema.js";
import { ContractLifecycleService } from "../rental/contract-lifecycle.service.js";
import { ContractPartiesService } from "../rental/contract-parties.service.js";
import { ContractsService } from "../rental/contracts.service.js";
import { confirmRentalSettlementSchema } from "../rental/dto/rental-settlements.dto.js";
import { buildOrganizationWriteLockQuery } from "../rental/organization-write-lock.repository.js";
import { RentalSettlementsService } from "../rental/rental-settlements.service.js";
import { allowedBusiness, businessSchemas as schemas } from "./business-actions.js";
import { settlementSummary } from "./settlement-actions.js";

@Injectable()
export class ContractActions {
  constructor(
    private readonly contracts: ContractsService,
    private readonly lifecycle: ContractLifecycleService,
    private readonly parties: ContractPartiesService,
    private readonly settlements: RentalSettlementsService,
  ) {}
  async prepareContract(
    auth: SessionAuthContext,
    action: Extract<ChatBusinessAction, `contract.${string}` | "settlement.confirm">,
    input: Record<string, unknown>,
    tx: AppDbTransaction,
  ) {
    if (auth.accessScope !== "organization" || !allowedBusiness(auth).includes(action))
      throw new ForbiddenException("无权操作当前组织合同");
    const result = schemas[action].safeParse(input);
    if (!result.success) throw new BadRequestException("请核对合同标识、日期、金额和必填项");
    const values = result.data;
    const context: Record<string, unknown> = {};
    const org = auth.organizationId;
    await buildOrganizationWriteLockQuery(tx, org);
    if ("contractId" in values) {
      const preview = await this.settlements.preview(auth, values, tx);
      return { values, context: settlementSummary(preview) };
    }
    if ("id" in values) {
      const [row] = await tx
        .select({
          contractNumber: c.contractNumber,
          status: c.status,
          propertyId: c.propertyId,
          startDate: c.startDate,
          endDate: c.endDate,
          rentAmountMinor: c.rentAmountMinor,
          terminationDate: c.terminationDate,
          updatedAt: c.updatedAt,
        })
        .from(c)
        .where(and(eq(c.organizationId, org), eq(c.id, values.id), isNull(c.deletedAt)))
        .for("update");
      if (!row) throw new NotFoundException("合同不存在");
      if (
        ["contract.confirm", "contract.update", "contract.delete"].includes(action) &&
        row.status !== "draft"
      )
        throw new ConflictException("请先选择草稿合同");
      if (action === "contract.revoke" && row.status !== "terminated")
        throw new ConflictException("请先选择已预约终止的合同");
      if (action === "contract.terminate" && row.status !== "confirmed")
        throw new ConflictException("当前合同不能终止");
      context.current = { ...row, updatedAt: row.updatedAt.toISOString() };
      if (action === "contract.confirm" || action === "contract.update") {
        const change: Partial<ReturnType<(typeof schemas)["contract.update"]["parse"]>> =
          action === "contract.update" ? schemas[action].parse(input) : {};
        const targets =
          change.spaces ??
          (await tx
            .select({ spaceId: spaces.spaceId })
            .from(spaces)
            .where(and(eq(spaces.organizationId, org), eq(spaces.contractId, values.id))));
        const startDate =
          change.startDate === undefined ? row.startDate?.replace(" ", "T") : change.startDate;
        const endDate =
          change.endDate === undefined ? row.endDate?.replace(" ", "T") : change.endDate;
        if (startDate && endDate && targets.length)
          await this.available(
            auth,
            tx,
            change.propertyId ?? row.propertyId,
            targets,
            startDate,
            endDate,
            values.id,
          );
        else if (action === "contract.confirm")
          throw new ConflictException("签约前请补齐空间与租期");
      }
    } else if (values.startDate && values.endDate && values.spaces) {
      await this.available(
        auth,
        tx,
        values.propertyId,
        values.spaces,
        values.startDate,
        values.endDate,
      );
    }
    return { values, context };
  }
  private async available(
    auth: AuthContext,
    tx: AppDbTransaction,
    propertyId: string,
    targets: { spaceId: string }[],
    startDate: string,
    endDate: string,
    excludeContractId?: string,
  ) {
    const result = await this.contracts.checkAvailability(
      auth,
      {
        propertyId,
        spaceIds: targets.map((s) => s.spaceId),
        startDate,
        endDate,
        excludeContractId,
      },
      tx,
    );
    if (!result.available) throw new ConflictException("租期冲突，请调整日期或更换空间");
  }
  async execute(
    auth: AuthContext,
    action: Extract<ChatBusinessAction, `contract.${string}` | "settlement.confirm">,
    input: Record<string, unknown>,
    tx: AppDbTransaction,
    context: Record<string, unknown>,
    key: string,
  ): Promise<string> {
    switch (action) {
      case "contract.draft":
        return (await this.contracts.create(auth, schemas[action].parse(input), tx)).id;
      case "contract.update":
        return (await this.contracts.update(auth, schemas[action].parse(input), tx)).id;
      case "contract.confirm":
        return (await this.lifecycle.confirm(auth, schemas[action].parse(input), tx)).id;
      case "contract.cancel":
        return (await this.lifecycle.cancel(auth, schemas[action].parse(input), tx)).id;
      case "contract.terminate":
        return (await this.lifecycle.terminate(auth, schemas[action].parse(input), tx)).id;
      case "contract.revoke":
        return (await this.lifecycle.revokeTermination(auth, schemas[action].parse(input), tx)).id;
      case "contract.renew":
        return (await this.lifecycle.renew(auth, schemas[action].parse(input), tx)).id;
      case "contract.parties":
        return (await this.parties.changeParties(auth, schemas[action].parse(input), tx)).id;
      case "contract.delete": {
        const dto = schemas[action].parse(input);
        await this.contracts.delete(auth, dto, tx);
        return dto.id;
      }
      case "settlement.confirm": {
        const dto = confirmRentalSettlementSchema.parse({
          ...input,
          expectedVersion: context.version,
          idempotencyKey: key,
        });
        return (await this.settlements.confirm(auth, dto, tx)).id;
      }
    }
  }
}
