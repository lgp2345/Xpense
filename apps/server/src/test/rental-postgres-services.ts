import { ForbiddenException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { PermissionKey } from "@xpense/shared";
import type { AuthContext } from "../common/auth/auth-context.js";
import { ServerConfigService } from "../config/config.service.js";
import { parseLoggingConfig } from "../config/logging-config.js";
import { DatabaseTransactionService } from "../db/database-transaction.service.js";
import type { AppDb } from "../db/db.module.js";
import { DB } from "../db/db.tokens.js";
import { AuditRepository } from "../modules/audit/audit.repository.js";
import { AuditService } from "../modules/audit/audit.service.js";
import { AccessService } from "../modules/iam/access.service.js";
import { BillingStartsRepository } from "../modules/rental/billing-starts.repository.js";
import { BillsRepository } from "../modules/rental/bills.repository.js";
import { ChargeTermsRepository } from "../modules/rental/charge-terms.repository.js";
import { ContractRelationsRepository } from "../modules/rental/contract-relations.repository.js";
import { ContractsRepository } from "../modules/rental/contracts.repository.js";
import { ContractsPolicyService } from "../modules/rental/contracts-policy.service.js";
import { FinanceRequestsRepository } from "../modules/rental/finance-requests.repository.js";
import { MeterReadingsRepository } from "../modules/rental/meter-readings.repository.js";
import { OrganizationWriteLockRepository } from "../modules/rental/organization-write-lock.repository.js";
import { PeriodBillVoidService } from "../modules/rental/period-bill-void.service.js";
import { PeriodBillsService } from "../modules/rental/period-bills.service.js";
import { PropertiesRepository } from "../modules/rental/properties.repository.js";
import { RentalCashRepository } from "../modules/rental/rental-cash.repository.js";
import { RentalCashService } from "../modules/rental/rental-cash.service.js";
import { RentalCashProjectionRepository } from "../modules/rental/rental-cash-projection.repository.js";
import { RentalFinanceSourceService } from "../modules/rental/rental-finance-source.service.js";
import { RentalSettlementsRepository } from "../modules/rental/rental-settlements.repository.js";
import { RentalSettlementsService } from "../modules/rental/rental-settlements.service.js";
import { SettlementProjectionService } from "../modules/rental/settlement-projection.service.js";
import { SettlementWriteService } from "../modules/rental/settlement-write.service.js";
import { SpacesRepository } from "../modules/rental/spaces.repository.js";
import { TenantsRepository } from "../modules/rental/tenants.repository.js";
import { OperationWriter } from "../modules/system-logs/operation-writer.js";

/** 独立真实服务图：仅鉴权上下文为夹具，来源、事务、锁、幂等和审计均为实际 provider。 */
export function createRentalPostgresServices(db: AppDb) {
  return Test.createTestingModule({
    providers: [
      { provide: DB, useValue: db },
      {
        provide: AccessService,
        useValue: {
          assertPermission(auth: AuthContext, permission: PermissionKey) {
            if (!auth.permissions.includes(permission))
              throw new ForbiddenException("缺少所需权限");
          },
        },
      },
      DatabaseTransactionService,
      RentalCashService,
      PeriodBillsService,
      PeriodBillVoidService,
      BillingStartsRepository,
      SettlementWriteService,
      RentalSettlementsService,
      RentalFinanceSourceService,
      SettlementProjectionService,
      ContractsPolicyService,
      OrganizationWriteLockRepository,
      PropertiesRepository,
      SpacesRepository,
      TenantsRepository,
      ContractsRepository,
      ContractRelationsRepository,
      BillsRepository,
      ChargeTermsRepository,
      MeterReadingsRepository,
      FinanceRequestsRepository,
      RentalCashRepository,
      RentalCashProjectionRepository,
      RentalSettlementsRepository,
      {
        provide: ServerConfigService,
        useValue: { env: { logging: parseLoggingConfig({}, "api") } },
      },
      OperationWriter,
      AuditService,
      AuditRepository,
    ],
  }).compile();
}
