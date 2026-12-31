import { Injectable } from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { requirePlatform } from "./command.repository.js";
import type { CallQuery, ReportFilters, ReportQuery } from "./dto/report.dto.js";
import { ReportRepository } from "./report.repository.js";
import { fen, margin, yuan } from "./report.rules.js";

function view(row: Awaited<ReturnType<ReportRepository["totals"]>>["rows"][number]) {
  return {
    organizationId: row.id,
    organizationName: row.name,
    receipts: fen(row.paid),
    refunds: fen(row.refunded),
    revenue: fen(row.revenue),
    calculatedCost: yuan(row.calculated),
    estimatedCost: yuan(row.estimated),
    pendingCount: row.pending,
    unavailableCount: row.unavailable,
    calls: row.calls,
    tokens: row.tokens,
    ...margin(row.revenue, row.calculated ?? "0", row.estimated ?? "0"),
  };
}
@Injectable()
export class ReportService {
  constructor(
    private readonly db: DatabaseTransactionService,
    private readonly repo: ReportRepository,
  ) {}
  overview(auth: SessionAuthContext, q: ReportFilters) {
    requirePlatform(auth);
    return this.db.run(async (tx) => {
      const [row] = (await this.repo.totals(tx, q)).rows;
      if (!row) throw Error("未返回经营汇总");
      return {
        ...view(row),
        platformCost: yuan(row.platform_cost),
        platformTokens: row.platform_tokens,
      };
    });
  }
  usage(auth: SessionAuthContext, q: ReportQuery) {
    requirePlatform(auth);
    return this.db.run(async (tx) => {
      const { rows, total } = await this.repo.totals(tx, q, q);
      return { items: rows.map(view), total, page: q.page, pageSize: q.pageSize };
    });
  }
  calls(auth: SessionAuthContext, q: CallQuery) {
    requirePlatform(auth);
    return this.db.run((tx) => this.repo.calls(tx, q));
  }
}
