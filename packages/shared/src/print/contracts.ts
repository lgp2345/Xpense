import { z } from "zod";
import type { PageResult } from "../pagination.js";
import { sceneCodes } from "./scenes.js";

export type Space = "platform" | "organization";
export type PrintData = {
  values: Record<string, string>;
  tables: Record<string, Record<string, string>[]>;
};
export type BindingIssue = {
  kind: "fatal" | "rebind";
  component: string;
  column?: number;
  reason: string;
};
const sceneCode = z.enum(sceneCodes);
const id = z.uuid();
const version = z.int32().positive();
const writeResultSchema = z.strictObject({ id, version });
export type WriteResult = z.infer<typeof writeResultSchema>;
const size = z.number().positive();
const edge = z.number().nonnegative();

const printComponentSchema = z
  .object({
    name: z.string(),
    type: z.string(),
    position: z.strictObject({ x: z.number(), y: z.number() }),
    width: edge,
    height: edge,
  })
  .catchall(z.json());

/** 正文按页保存，静态层由 pdfme 在每个物理页面绘制一次。 */
export const printTemplateSchema = z.strictObject({
  backgroundPdf: z
    .string()
    .max(1048576)
    .regex(/^data:application\/pdf;base64,JVBERi0[A-Za-z0-9+/]*={0,2}$/)
    .optional(),
  basePdf: z.strictObject({
    width: size,
    height: size,
    padding: z.tuple([edge, edge, edge, edge]),
    staticSchema: z.array(printComponentSchema).optional(),
  }),
  schemas: z.array(z.array(printComponentSchema)).min(1),
});
export type PrintTemplate = z.infer<typeof printTemplateSchema>;
/** 旧模板使用字段编码字符串。公式编码只在当前表格内有效。 */
const columnBinding = z.union([
  z.string(),
  z.strictObject({ type: z.literal("constant"), value: z.string().max(2048) }),
  z.strictObject({
    type: z.literal("formula"),
    code: z.string().max(64),
    expression: z.string().max(514),
    precision: z.int().min(0).max(12).nullable(),
    emptyValue: z.enum(["dash", "blank", "zero"]),
  }),
]);
export type ColumnBinding = z.infer<typeof columnBinding>;
const tableBinding = z.strictObject({
  dataSource: z.string(),
  columns: z.array(columnBinding),
  confirmedHeaders: z.array(z.string()),
  needsConfirmation: z.boolean(),
});
export const fieldBindingsSchema = z.strictObject({ tables: z.record(z.string(), tableBinding) });
export type FieldBindings = z.infer<typeof fieldBindingsSchema>;
const footerGroup = z.strictObject({ names: z.array(z.string()), mode: z.enum(["last", "every"]) });
export const paginationSettingsSchema = z.strictObject({
  overflow: z.enum(["auto", "limit"]),
  repeatHead: z.boolean(),
  showPageNumber: z.boolean(),
  totals: footerGroup,
  signatures: footerGroup,
});
export type PaginationSettings = z.infer<typeof paginationSettingsSchema>;
const management = { enabled: z.boolean(), isDefault: z.boolean(), sortOrder: z.int32() };
export const printDraftSchema = z.strictObject({
  name: z.string().trim().min(1),
  sceneCode,
  template: printTemplateSchema,
  fieldBindings: fieldBindingsSchema,
  paginationSettings: paginationSettingsSchema,
  ...management,
  remark: z.string().nullable(),
});
export type PrintDraft = z.infer<typeof printDraftSchema>;

const pageNumber = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .pipe(z.coerce.number<string | number>().int().positive());
const pagination = {
  page: pageNumber.default(1),
  pageSize: pageNumber.pipe(z.number().max(100)).default(20),
};
export const scenesSchema = z.strictObject({});
export const fieldsSchema = z.strictObject({ sceneCode });
export const listSchema = z.strictObject({
  ...pagination,
  name: z.string().optional(),
  moduleCode: z.literal("rental_bills").optional(),
  sceneCode: sceneCode.optional(),
  enabled: z
    .union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")])
    .optional(),
});
export const detailSchema = z.strictObject({ id });
export type ScenesQuery = z.infer<typeof scenesSchema>;
export type FieldsQuery = z.infer<typeof fieldsSchema>;
export type ListQuery = z.infer<typeof listSchema>;
export type DetailQuery = z.infer<typeof detailSchema>;

const expectedDefault = writeResultSchema.nullable().optional();
function hasDefaultSnapshot(input: {
  isDefault?: boolean | undefined;
  expectedDefault?: WriteResult | null | undefined;
}) {
  return !input.isDefault || input.expectedDefault !== undefined;
}
const versioned = { id, expectedVersion: version };
/** 新建或复制时校验来源快照，设默认须显式提交原默认项或 null。 */
export const createTemplateSchema = z
  .strictObject({
    ...printDraftSchema.shape,
    source: writeResultSchema.optional(),
    expectedDefault,
  })
  .refine(hasDefaultSnapshot);
/** 设计保存必须包含整份配置，列表仅允许修改启停、默认及排序。 */
export const updateTemplateSchema = z
  .union([
    z.strictObject({ ...versioned, ...printDraftSchema.shape, expectedDefault }),
    z
      .strictObject({
        ...versioned,
        ...z.strictObject(management).partial().shape,
        expectedDefault,
      })
      .refine(
        (input) =>
          input.enabled !== undefined ||
          input.isDefault !== undefined ||
          input.sortOrder !== undefined,
      ),
  ])
  .refine(hasDefaultSnapshot);
export const deleteTemplateSchema = z.strictObject(versioned);
export type CreateTemplate = z.infer<typeof createTemplateSchema>;
export type UpdateTemplate = z.infer<typeof updateTemplateSchema>;
export type DeleteTemplate = z.infer<typeof deleteTemplateSchema>;

const selection = { sceneCode, businessId: id };
export const availableSchema = z.strictObject({ ...selection, ...pagination });
export const previewSchema = z.strictObject({
  ...selection,
  templateId: id,
  expectedVersion: version,
});
export type AvailableQuery = z.infer<typeof availableSchema>;
export type PreviewRequest = z.infer<typeof previewSchema>;
export type AvailableTemplate = WriteResult & {
  name: string;
  source: "system" | "organization";
  width: number;
  height: number;
};
export type AvailablePage = PageResult<AvailableTemplate> & {
  preferredTemplate: AvailableTemplate | null;
};
export type TemplateSummary = AvailableTemplate &
  Pick<PrintDraft, "sceneCode" | "enabled" | "isDefault" | "sortOrder"> & {
    updatedBy: string;
    updatedAt: string;
    capabilities: { canUpdate: boolean; canCopy: boolean; canDelete: boolean };
  };
export type TemplatePage = PageResult<TemplateSummary> & { currentDefault?: WriteResult | null };
export type TemplateDetail = TemplateSummary & PrintDraft;
