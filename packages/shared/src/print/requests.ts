import { z } from "zod";
import {
  layoutSchema,
  type PrintChoice,
  type PrintDocument,
  type PrintTemplate,
} from "./template.js";

const scope = { propertyId: z.string().uuid().nullable() };
const template = { ...scope, id: z.string().uuid() };
const write = { ...template, revision: z.number().int().positive() };
const name = z.string().trim().min(1).max(60);
/** 模板管理按操作区分输入，拒绝由客户端指定组织和操作者。 */
export const templateRequest = z.discriminatedUnion("action", [
  z.strictObject({ ...scope, action: z.literal("list") }),
  z.strictObject({ ...write, action: z.literal("copy"), name, layout: layoutSchema }),
  z.strictObject({ ...write, action: z.literal("save"), name, layout: layoutSchema }),
  z.strictObject({ ...write, action: z.literal("publish") }),
  z.strictObject({ ...write, action: z.literal("restore"), version: z.number().int().positive() }),
  z.strictObject({
    ...write,
    action: z.literal("configure"),
    key: z.enum(["enabled", "isDefault", "hidden"]),
    value: z.boolean(),
  }),
  z.strictObject({ ...template, action: z.literal("history") }),
]);
export type TemplateRequest = z.output<typeof templateRequest>;
export type TemplateResult = {
  items: PrintTemplate[];
  versions?: {
    version: number;
    layout: PrintTemplate["draft"];
    author: string;
    createdAt: string;
  }[];
};
const receipt = { receiptId: z.string().uuid() };
const preview = { ...receipt, templateId: z.string().uuid() };
/** 首次确认必须回传服务端针对预览内容生成的校验值。 */
export const receiptRequest = z.discriminatedUnion("action", [
  z.strictObject({ ...receipt, action: z.literal("status") }),
  z.strictObject({ ...preview, action: z.literal("preview") }),
  z.strictObject({ ...preview, action: z.literal("confirm"), token: z.string().length(64) }),
  z.strictObject({ ...receipt, action: z.literal("reprint") }),
  z.strictObject({
    receiptId: z.union([z.string().uuid(), z.string().regex(/^RC-\d{4}-\d{6,19}$/)]),
    action: z.literal("sample"),
    propertyId: z.string().uuid(),
  }),
]);
export type ReceiptRequest = z.output<typeof receiptRequest>;
export type ReceiptResult = {
  choices: PrintChoice[];
  revoked: boolean;
  document?: PrintDocument;
  token?: string;
  snapshotId?: string;
  sample?: PrintDocument["data"];
};
