import type { Template } from "@pdfme/common";
import { layoutSchema, type PrintLayout, receiptFields } from "@xpense/shared";

const rowNumbers = (layout: PrintLayout) =>
  [...new Set(layout.fields.map((f) => f.row))].sort((a, b) => a - b);
export function designerTemplate(layout: PrintLayout): Template {
  const { width, margin, fields } = layout;
  const area = width - 2 * margin;
  const rows = rowNumbers(layout);
  return {
    basePdf: {
      width,
      height: Math.max(layout.height ?? 0, rows.length * 13 + 2 * margin + 10),
      padding: [0, 0, 0, 0],
    },
    schemas: [
      fields.map((field, i) => ({
        name: `field_${i}`,
        type: "text",
        fontName: "NotoSansSC",
        fontSize: field.size,
        content:
          field.prefix +
          (field.label || (field.key === "fixed" ? "固定文字" : receiptFields[field.key].label)) +
          field.suffix,
        position: {
          x: margin + (area * field.x) / 100,
          y: margin + rows.indexOf(field.row) * 13 + (field.row >= 30 ? 10 : 0),
        },
        width: (area * field.width) / 100,
        height: 12,
      })),
    ],
  };
}
// 画布只接收位置、宽度和字号。真实文字、字段键与权限均由业务层管理。
export function applyDesign(layout: PrintLayout, template: Template): PrintLayout {
  const shapes = template.schemas[0];
  if (template.schemas.length !== 1 || shapes?.length !== layout.fields.length)
    throw new Error("请在字段库增删字段，画布仅用于排版");
  const percent = (mm: number) => Math.round((mm * 1000) / (layout.width - 2 * layout.margin)) / 10;
  const original = rowNumbers(layout);
  const items = layout.fields.map((f, i) => {
    const shape = shapes.find((s) => s.name === `field_${i}`);
    if (shape?.type !== "text") throw new Error("请保留原字段名称与类型");
    return {
      y: Math.round(shape.position.y),
      field: {
        ...f,
        x: percent(shape.position.x - layout.margin),
        width: percent(shape.width),
        size: shape.fontSize ?? f.size,
      },
    };
  });
  for (const tail of [false, true]) {
    const group = items.filter((item) => item.field.row >= 30 === tail);
    const rows = [...new Set(group.map((item) => item.y))].sort((a, b) => a - b);
    const old = original.filter((r) => r >= 30 === tail);
    for (const item of group) {
      const index = rows.indexOf(item.y);
      item.field.row =
        old.length === rows.length ? (old[index] ?? item.field.row) : index + (tail ? 30 : 0);
    }
  }
  const result = layoutSchema.safeParse({ ...layout, fields: items.map((item) => item.field) });
  if (!result.success) throw new Error("请检查边距、字号和同行字段重叠，字段宽度至少占 20%");
  return result.data;
}
