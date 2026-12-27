import { expect, it } from "vitest";
import {
  availableSchema,
  createTemplateSchema,
  deleteTemplateSchema,
  detailSchema,
  fieldsSchema,
  listSchema,
  previewSchema,
  scenesSchema,
  updateTemplateSchema,
} from "./contracts.js";

const id = "ec40700f-a100-487b-a62c-9c286da90e92";
const sceneCode = "rental.bill.collection";
const selection = { sceneCode, businessId: id };
const versioned = { id, expectedVersion: 1 };
const group = { names: [], mode: "last" };
const draft = {
  sceneCode,
  name: "样单",
  template: { basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] }, schemas: [[]] },
  fieldBindings: { tables: {} },
  paginationSettings: {
    overflow: "auto",
    repeatHead: true,
    showPageNumber: false,
    totals: group,
    signatures: group,
  },
  enabled: true,
  isDefault: true,
  sortOrder: 0,
  remark: null,
};
it("T01 只允许单张账单和已选择的模板版本", () => {
  const preview = { ...selection, templateId: id, expectedVersion: 1 };
  expect(previewSchema.parse(preview)).toEqual(preview);
  for (const extra of [
    { amount: "1" },
    { businessId: [id] },
    { businessId: "bad" },
    { expectedVersion: 0 },
    { template: {} },
    { sceneCode: "other" },
    { printedBy: "姓名" },
  ])
    expect(previewSchema.safeParse({ ...preview, ...extra }).success).toBe(false);
  expect(availableSchema.parse({ ...selection, page: "1", pageSize: "20" })).toEqual({
    ...selection,
    page: 1,
    pageSize: 20,
  });
  expect(availableSchema.safeParse({ ...selection, page: 1, pageSize: 0 }).success).toBe(false);
});
it("所有接口拒绝越权字段", () => {
  for (const [schema, input] of [
    [scenesSchema, {}],
    [fieldsSchema, { sceneCode }],
    [listSchema, { page: 1, pageSize: 20 }],
    [detailSchema, { id }],
    [createTemplateSchema, { ...draft, expectedDefault: null }],
    [updateTemplateSchema, { ...versioned, enabled: false }],
    [deleteTemplateSchema, versioned],
    [availableSchema, { ...selection, page: 1, pageSize: 20 }],
  ] as const) {
    expect(schema.safeParse(input).success).toBe(true);
    for (const key of ["organizationId", "operatorId", "version"])
      expect(schema.safeParse({ ...input, [key]: id }).success).toBe(false);
  }
  expect(listSchema.parse({ page: "1", pageSize: "20", enabled: "false" }).enabled).toBe(false);
});
it("设默认需要显式声明当前默认模板，不接受不完整的设计或空补丁", () => {
  for (const [schema, input] of [
    [createTemplateSchema, draft],
    [updateTemplateSchema, { ...versioned, ...draft }],
    [updateTemplateSchema, { ...versioned, isDefault: true }],
  ] as const) {
    expect(schema.safeParse(input).success).toBe(false);
    for (const expectedDefault of [null, { id, version: 1 }])
      expect(schema.safeParse({ ...input, expectedDefault }).success).toBe(true);
  }
  for (const patch of [{}, { sceneCode }, { template: draft.template }])
    expect(updateTemplateSchema.safeParse({ ...versioned, ...patch }).success).toBe(false);
  for (const basePdf of ["data:application/pdf", { ...draft.template.basePdf, staticSchema: [{}] }])
    expect(
      createTemplateSchema.safeParse({
        ...draft,
        isDefault: false,
        template: { ...draft.template, basePdf },
      }).success,
    ).toBe(false);
});

it("新建和更新可保存单层静态组件，拒绝嵌套分页", () => {
  const item = { name: "logoLine", type: "line", position: { x: 1, y: 1 }, width: 30, height: 0.5 };
  for (const staticSchema of [[], [item], [[item]]]) {
    const template = { ...draft.template, basePdf: { ...draft.template.basePdf, staticSchema } };
    const value = { ...draft, template, isDefault: false };
    for (const result of [
      createTemplateSchema.safeParse(value),
      updateTemplateSchema.safeParse({ ...versioned, ...value }),
    ]) {
      if (Array.isArray(staticSchema[0])) expect(result.success).toBe(false);
      else expect(result.data).toMatchObject({ template });
    }
  }
});
