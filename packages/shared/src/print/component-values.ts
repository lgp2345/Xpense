import type { PrintComponent } from "./template-guard.js";

const flags = new Set(["checkbox", "radioGroup", "circleMark"]);
const dates = new Set(["date", "dateTime", "time"]);
export const valueTypes = new Set([...flags, ...dates, "select", "code128", "ean13"]);

function validEan(value: string) {
  if (!/^\d{12,13}$/.test(value)) return false;
  if (value.length === 12) return true;
  const sum = Array.from(value).reduce(
    (total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1),
    0,
  );
  return sum % 10 === 0;
}

/** 已按组织时区取值。保留当地日期和时间，避免把纯日期按 UTC 解析后偏移一天。 */
function dateValue(type: string, value: string) {
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
  if (type === "time" && clock.test(value)) return value;
  const parts = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](.+))?$/.exec(value);
  if (!parts) return;
  const [, year, month, day, time] = parts;
  const date = `${year}-${month}-${day}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return;
  if (time && !clock.test(time)) return;
  if (type === "date") return `${date}T00:00:00`;
  if (!time) return;
  return type === "time" ? time : `${date}T${time}`;
}

/** 校验原生控件的值，避免无效条码被生成器静默跳过。 */
export function componentValue(c: PrintComponent, value: string) {
  if (dates.has(c.type)) {
    if (!value) return "";
    const local = dateValue(c.type, value);
    if (!local) throw Error("日期或时间无效");
    return local;
  }
  if (flags.has(c.type)) {
    if (["true", "1", "是"].includes(value)) return "true";
    if (["false", "0", "否", ""].includes(value)) return "false";
    throw Error("请选择有效的勾选状态");
  }
  if (c.type === "select" && value && (!Array.isArray(c.options) || !c.options.includes(value)))
    throw Error("选中值不在选项列表中");
  if (c.type === "ean13" && !validEan(value))
    throw Error("EAN13 需要 12 位数字或带正确校验位的 13 位数字");
  if (c.type === "code128" && !/^[ -~]+$/.test(value))
    throw Error("Code128 仅支持可打印的 ASCII 字符");
  return value;
}

export function listItems(content: string) {
  if (!content.trim()) return [];
  if (!content.trimStart().startsWith("[")) return content.split(/\r\n|\r|\n/);
  const items: unknown = JSON.parse(content);
  if (!Array.isArray(items) || !items.every((item) => typeof item === "string"))
    throw Error("列表内容无效");
  return items as string[];
}

export function fixedRows(content: string, columns: number) {
  const rows: unknown = JSON.parse(content);
  if (
    !Array.isArray(rows) ||
    !rows.every(
      (row) =>
        Array.isArray(row) &&
        row.length === columns &&
        row.every((cell) => typeof cell === "string"),
    )
  )
    throw Error("静态表格内容无效");
  return rows as string[][];
}
