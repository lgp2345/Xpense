import {
  formatMinorMoney,
  formatReceiptField,
  type PrintLayout,
  type ReceiptData,
  receiptColumns,
} from "@xpense/shared";

type Cell = { text: string; x: number; width: number; size: number };
type Block = { kind: "field" | "header" | "item"; cells: Cell[]; height: number; index?: number };
type Page = { used: number; blocks: Block[] };
/** 以毫米计算行框，按中西文字宽保守折行。表头与后续第一行一起分页。 */
export function pages(layout: PrintLayout, data: ReceiptData) {
  const { width, height, margin, fontSize, columns } = layout;
  const area = width - 2 * margin;
  const limit = height === null ? Infinity : height - 2 * margin;
  const result: Page[] = [];
  let page: Page = { used: 0, blocks: [] };
  function next() {
    page = { used: 0, blocks: [] };
    result.push(page);
  }
  next();
  function block(kind: Block["kind"], cells: Cell[], index?: number): Block {
    const heights = cells.map((c) => {
      const em = (c.size * 25.4) / 72;
      const units = Array.from(c.text).reduce(
        (sum, ch) => sum + (ch.charCodeAt(0) < 128 ? 0.65 : 1.05),
        0,
      );
      const lines = Math.max(
        1,
        Math.ceil(units / Math.max(1, Math.floor(((area * c.width) / 100 - 2) / em))),
      );
      return lines * em * 1.45 + 2.4;
    });
    return { kind, cells, height: Math.max(...heights), index };
  }
  function add(b: Block) {
    if (b.height > limit) throw new Error("单行内容超过纸张高度，请增大纸型或缩小字号");
    if (page.used + b.height > limit + 0.001) next();
    page.blocks.push(b);
    page.used += b.height;
  }
  const fields = new Map<number, Cell[]>();
  for (const f of layout.fields) {
    const text =
      f.key === "fixed"
        ? f.prefix + f.label + f.suffix
        : formatReceiptField(data, { ...f, key: f.key });
    if (!text) continue;
    const row = fields.get(f.row) ?? [];
    row.push({ text, size: f.size, x: f.x, width: f.width });
    fields.set(f.row, row);
  }
  const rows = [...fields].sort(([a], [b]) => a - b);
  for (const [row, cells] of rows) if (row < 30) add(block("field", cells, row));
  const cell = (text: string, i: number) => ({
    text,
    x: (i * 100) / columns.length,
    width: 100 / columns.length,
    size: fontSize,
  });
  const header = block(
    "header",
    columns.map((key, i) => cell(receiptColumns[key].label, i)),
  );
  for (const [index, line] of data.lines.entries()) {
    const item = block(
      "item",
      columns.map((key, i) =>
        cell(
          key === "amountMinor"
            ? formatMinorMoney(line.amountMinor, data.currencyCode)
            : (line[key] ?? ""),
          i,
        ),
      ),
      index,
    );
    if (header.height + item.height > limit)
      throw new Error("纸张无法容纳表头与明细，请调整字号或纸型");
    if (!index || page.used + item.height > limit + 0.001) {
      if (page.used + header.height + item.height > limit + 0.001 && page.used) next();
      add(header);
    }
    add(item);
  }
  const tail = rows.filter(([row]) => row >= 30).map(([row, cells]) => block("field", cells, row));
  const total = tail.reduce((n, b) => n + b.height, 0);
  if (total <= limit && page.used + total > limit + 0.001) next();
  for (const b of tail) add(b);
  return result;
}
