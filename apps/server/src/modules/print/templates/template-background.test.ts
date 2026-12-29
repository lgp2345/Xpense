import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PDFDocument } from "@pdfme/pdf-lib";
import { standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { DatabaseTransactionService } from "../../../db/database-transaction.service.js";
import { TemplateWriteService } from "./template-write.service.js";

it("写入模板先检查权限，再校验 PDF 底图及真实尺寸，错误不进入事务", async () => {
  const run = vi.fn().mockResolvedValue({ id: "saved", version: 1 });
  const module = await Test.createTestingModule({
    providers: [TemplateWriteService, { provide: DatabaseTransactionService, useValue: { run } }],
  }).compile();
  const service = module.get(TemplateWriteService);
  const row = standardTemplates()[0];
  if (!row) throw Error("缺少样单");
  const input = structuredClone(row.draft);
  input.isDefault = false;
  input.template.backgroundPdf = "data:application/pdf;base64,JVBERi0x";
  const scope = {
    space: "platform",
    organizationId: null,
    actorUserId: "actor",
    permissions: [],
  } as const;
  const command = { action: "create", input } as const;
  await expect(
    service.write({ ...scope, space: "organization", organizationId: "org" }, command),
  ).rejects.toThrow(ForbiddenException);
  await expect(service.write(scope, command)).rejects.toThrow(BadRequestException);
  const doc = await PDFDocument.create();
  doc.addPage([360, 720]).drawText("Invoice");
  input.template.backgroundPdf = await doc.saveAsBase64({ dataUri: true });
  await expect(service.write(scope, command)).rejects.toThrow(/尺寸/);
  expect(run).not.toHaveBeenCalled();
  input.template.basePdf = { width: 127, height: 254, padding: [0, 0, 0, 0] };
  await service.write(scope, command);
  expect(run).toHaveBeenCalledOnce();
  await module.close();
});
