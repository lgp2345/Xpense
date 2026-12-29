import { binary, bounded, display, numeric, operation, type Value } from "./expression-values.js";

type Scope = {
  field: (name: string, raw?: boolean) => Value;
  rows: (name: string) => string[][];
  sum?: Value;
  row?: string[];
};
type Compute = (scope: Scope) => Value;
const precedence = new Map<string, number>([
  ["||", 1],
  ["&&", 2],
  ["==", 3],
  ["!=", 3],
  ["===", 3],
  ["!==", 3],
  ["<", 4],
  [">", 4],
  ["<=", 4],
  [">=", 4],
  ["+", 5],
  ["-", 5],
  ["*", 6],
  ["/", 6],
  ["%", 6],
]);
const symbol = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const blocked = new Set([
  "constructor",
  "__proto__",
  "prototype",
  "globalThis",
  "window",
  "this",
  "Function",
  "eval",
]);
const invalid = () => Error("公式语法无效或包含不支持的操作");
function identifier(text: string) {
  if (!symbol.test(text) || blocked.has(text)) throw invalid();
  return text;
}

/** 解析有限的 pdfme 表达式。字段只经 Scope 读取，不执行脚本或任意属性访问。 */
export function compileExpression(source: string) {
  if (source.length > 512) throw Error("单个公式不能超过 512 个字符");
  const tokens =
    source.match(
      /"[^"\\]*"|'[^'\\]*'|[\p{L}_$][\p{L}\p{N}_$]*|\d+(?:\.\d+)?|===|!==|=>|==|!=|<=|>=|&&|\|\||\S/gu,
    ) ?? [];
  if (tokens.length > 128) throw Error("公式过于复杂");
  let index = 0;
  const peek = () => tokens[index] ?? "";
  const take = () => tokens[index++] ?? "";
  function accept(value: string) {
    if (peek() !== value) return false;
    index++;
    return true;
  }
  function expect(value: string) {
    if (!accept(value)) throw invalid();
  }
  const fields = new Set<string>();
  const tables = new Map<string, Set<number>>();
  let local: { sum: string; row: string; columns: Set<number> } | undefined;

  function aggregate(name: string): Compute {
    if (local) throw Error("不能嵌套表格汇总");
    const columns = tables.get(name) ?? new Set<number>();
    tables.set(name, columns);
    if (accept("length")) return (ctx) => numeric(String(ctx.rows(name).length));
    expect("reduce");
    expect("(");
    expect("(");
    const sum = identifier(take());
    expect(",");
    const row = identifier(take());
    if (sum === row) throw invalid();
    expect(")");
    expect("=>");
    local = { sum, row, columns };
    const body = parse();
    local = undefined;
    expect(",");
    const initial = parse();
    expect(")");
    return (ctx) =>
      ctx.rows(name).reduce<Value>((sum, row) => bounded(body({ ...ctx, sum, row })), initial(ctx));
  }

  function atom(): Compute {
    if (accept("(")) {
      const expr = parse();
      expect(")");
      return expr;
    }
    if (accept("!")) {
      const expr = parse(7);
      return (ctx) => !expr(ctx);
    }
    if (accept("-")) {
      const expr = parse(7);
      return (ctx) => -numeric(expr(ctx));
    }
    if (accept("+")) {
      const expr = parse(7);
      return (ctx) => numeric(expr(ctx));
    }
    const token = take();
    if (/^\d/.test(token)) {
      const value = numeric(token);
      return () => value;
    }
    if (token.length >= 2 && /^['"]/.test(token)) return () => token.slice(1, -1);
    if (token === "true" || token === "false") return () => token === "true";
    identifier(token);
    if (local && token === local.sum) return (ctx) => ctx.sum ?? 0n;
    if (local && token === local.row) {
      expect("[");
      const column = take();
      expect("]");
      if (!/^\d{1,4}$/.test(column)) throw invalid();
      local.columns.add(Number(column));
      return (ctx) => ctx.row?.[Number(column)] ?? "";
    }
    let name = token;
    if (name === "Math") {
      expect(".");
      name = `Math.${identifier(take())}`;
    }
    if (accept("(")) {
      const args = [parse()];
      while (accept(",")) args.push(parse());
      expect(")");
      const fn = operation(name, args.length);
      return (ctx) => fn(args.map((arg) => arg(ctx)));
    }
    if (peek() === "." && tokens[index + 1] !== "toFixed") {
      take();
      return aggregate(name);
    }
    fields.add(name);
    return (ctx) => ctx.field(name);
  }
  function parse(min = 0): Compute {
    let left = atom();
    if (accept(".")) {
      expect("toFixed");
      expect("(");
      const digits = peek() === ")" ? "0" : take();
      expect(")");
      if (!/^\d+$/.test(digits) || Number(digits) > 12) throw invalid();
      const target = left;
      left = (ctx) => display(numeric(target(ctx)), Number(digits));
    }
    for (;;) {
      const op = peek(),
        level = precedence.get(op);
      if (level === undefined || level < min) break;
      take();
      const first = left,
        right = parse(level + 1);
      left = (ctx) => {
        const a = first(ctx);
        if (op === "||") return a || right(ctx);
        if (op === "&&") return a && right(ctx);
        return binary(op, a, right(ctx));
      };
    }
    if (!min && accept("?")) {
      const condition = left,
        yes = parse();
      expect(":");
      const no = parse();
      return (ctx) => (condition(ctx) ? yes(ctx) : no(ctx));
    }
    return left;
  }
  const compute = parse();
  if (index !== tokens.length) throw invalid();
  if (
    (fields.has("currentPage") || fields.has("totalPages")) &&
    source !== "currentPage" &&
    source !== "totalPages"
  )
    throw Error("页码请单独使用 {currentPage} 或 {totalPages}");
  return { fields, tables, compute };
}

export function expressions(content: string) {
  const parts = [...content.matchAll(/\{([^{}]*)\}/g)];
  if (parts.length > 64 || /[{}]/.test(content.replace(/\{[^{}]*\}/g, ""))) throw invalid();
  return parts.map(([, source = ""]) => compileExpression(source.trim()));
}

export function evaluateText(
  content: string,
  scope: Scope,
  escapeValue: (value: string) => string = (v) => v,
) {
  const parts = expressions(content);
  let index = 0,
    length = 0;
  return content.replace(/\{([^{}]*)\}/g, (_token, code: string) => {
    const expr = parts[index++];
    if (!expr) throw invalid();
    if (code.trim() === "currentPage" || code.trim() === "totalPages") return `{${code.trim()}}`;
    const value = expr.fields.has(code.trim())
      ? scope.field(code.trim(), true)
      : expr.compute(scope);
    const result = escapeValue(display(value));
    length += result.length;
    if (length > 65536) throw Error("公式输出过长");
    return result;
  });
}
