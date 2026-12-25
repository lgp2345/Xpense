import { createHash } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PrintDocument, ReceiptRequest, ReceiptResult } from "@xpense/shared";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { AccessService } from "../iam/access.service.js";
import { mapReceipt } from "./document-types/receipt/receipt-data.js";
import { PrintRepository } from "./print.repository.js";
import { ReceiptsRepository } from "./receipts.repository.js";

@Injectable()
export class ReceiptsService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly repo: PrintRepository,
    private readonly receipts: ReceiptsRepository,
    private readonly access: AccessService,
  ) {}
  run(auth: AuthContext, input: ReceiptRequest): Promise<ReceiptResult> {
    const { organizationId, userId } = auth;
    const { receiptId, action } = input;
    this.access.assertPermission(auth, "rental_properties:read");
    this.access.assertPermission(auth, "rental_bills:read");
    if (action === "sample") {
      this.access.assertPermission(auth, "print_templates:read");
      this.access.assertPermission(auth, "print_templates:property");
    } else if (action !== "status") this.access.assertPermission(auth, "rental_receipts:print");
    return this.transactions.run(async (tx) => {
      await this.repo.lock(tx, organizationId);
      const source = await this.receipts.source(tx, organizationId, receiptId);
      if (!source) throw new NotFoundException("未找到对应账单收款");
      const { propertyId, contractId, revokedAt } = source;
      const property = await this.repo.property(tx, organizationId, propertyId);
      const result: ReceiptResult = { choices: [], revoked: Boolean(revokedAt) };
      if (action === "sample") {
        if (input.propertyId !== propertyId) throw new ForbiddenException("样例不属于当前房产");
        return { ...result, sample: mapReceipt({ ...source, propertyName: property.name }, null) };
      }
      if (revokedAt && action !== "status") throw new ConflictException("收款已撤销");
      const saved = await this.receipts.find(tx, organizationId, receiptId);
      if (saved) return { ...result, snapshotId: saved.id, document: saved.document };
      if (action === "reprint") throw new NotFoundException("尚未出单");
      if (revokedAt) return result;
      this.access.assertPermission(auth, "rental_receipts:print");
      const templates = await this.repo.choices(tx, organizationId, propertyId);
      result.choices = templates.map(({ id, name, isDefault }) => ({ id, name, isDefault }));
      if (action === "status") return result;
      const selected = templates.find((t) => t.id === input.templateId);
      if (!selected) throw new ConflictException("打印模板不可用，请重新选择");
      const { id: templateId, published, creator } = selected;
      const document: PrintDocument = {
        version: 1,
        templateId,
        published,
        layout: await this.repo.version(tx, organizationId, templateId, published),
        data: mapReceipt({ ...source, propertyName: property.name }, creator),
      };
      const token = createHash("sha256")
        .update(JSON.stringify([organizationId, receiptId, document]))
        .digest("hex");
      if (action === "preview" || input.token !== token) return { ...result, token, document };
      const row = await this.receipts.save(tx, {
        organizationId,
        contractId,
        receiptId,
        document,
        operatorId: userId,
      });
      return { ...result, document, snapshotId: row.id };
    });
  }
}
