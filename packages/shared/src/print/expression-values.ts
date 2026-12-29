/** 仅用于打印展示。定点数保留 12 位小数，避免金额通过浮点运算丢失分位。 */
export type Value = bigint | boolean | string;
const unit = 10n ** 12n;
const limit = 10n ** 48n;

export function bounded(value: Value) {
  if (
    typeof value === "string"
      ? value.length > 16384
      : typeof value === "bigint" && (value >= limit || value <= -limit)
  )
    throw Error("公式结果过长或超出数值范围");
  return value;
}
export function numeric(value: Value): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "boolean") return value ? unit : 0n;
  const text = value.trim();
  if (text.length > 64 || !/^[-+]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,12})?$/.test(text))
    throw Error("公式需要有效数字，请检查空值和字段格式");
  const [integer = "0", fraction = ""] = text.replaceAll(",", "").split(".");
  const n =
    BigInt(integer) * unit + (text.startsWith("-") ? -1n : 1n) * BigInt(fraction.padEnd(12, "0"));
  bounded(n);
  return n;
}
function divide(a: bigint, b: bigint) {
  if (!b) throw Error("公式除数不能为零");
  const abs = (v: bigint) => (v < 0n ? -v : v);
  return ((abs(a) + abs(b) / 2n) / abs(b)) * (a < 0n !== b < 0n ? -1n : 1n);
}
export function display(v: Value, digits?: number) {
  if (typeof v !== "bigint") return String(v);
  const places = digits ?? 12;
  if (!Number.isInteger(places) || places < 0 || places > 12)
    throw Error("保留小数位数应在 0 到 12 之间");
  const n = divide(v, 10n ** BigInt(12 - places));
  const raw = (n < 0n ? -n : n).toString().padStart(places + 1, "0");
  const fraction = places ? raw.slice(-places) : "";
  const tail = digits === undefined ? fraction.replace(/0+$/, "") : fraction;
  return (n < 0n ? "-" : "") + (places ? raw.slice(0, -places) : raw) + (tail ? `.${tail}` : "");
}
export function binary(op: string, a: Value, b: Value): Value {
  if (op === "===" || op === "!==") return (a === b) === (op === "===");
  if (op === "==" || op === "!=")
    return (typeof a === typeof b ? a === b : numeric(a) === numeric(b)) === (op === "==");
  if (op === "+" && (typeof a === "string" || typeof b === "string"))
    return bounded(display(a) + display(b));
  const x = numeric(a),
    y = numeric(b);
  switch (op) {
    case "+":
      return bounded(x + y);
    case "-":
      return bounded(x - y);
    case "*":
      return bounded(divide(x * y, unit));
    case "/":
      return bounded(divide(x * unit, y));
    case "%":
      if (!y) throw Error("公式除数不能为零");
      return x % y;
    case ">":
      return x > y;
    case ">=":
      return x >= y;
    case "<":
      return x < y;
    case "<=":
      return x <= y;
    default:
      throw Error("不支持的运算符");
  }
}

export function operation(name: string, count: number) {
  const many = name === "Math.min" || name === "Math.max";
  if (count < 1 || (!many && count !== 1)) throw Error("公式函数参数个数不正确");
  if (name === "String") return ([v = ""]: Value[]) => display(v);
  if (name === "Boolean") return ([v]: Value[]) => Boolean(v);
  const functions: Record<string, (n: bigint) => bigint> = {
    Number: (n) => n,
    parseFloat: (n) => n,
    parseInt: (n) => (n / unit) * unit,
    "Math.abs": (n) => (n < 0n ? -n : n),
    "Math.floor": (n) => n - (((n % unit) + unit) % unit),
    "Math.ceil": (n) => n + (((-n % unit) + unit) % unit),
    "Math.round": (n) => n + unit / 2n - ((((n + unit / 2n) % unit) + unit) % unit),
    "Math.trunc": (n) => (n / unit) * unit,
  };
  if (!many && !Object.hasOwn(functions, name)) throw Error("不支持的公式函数");
  return (args: Value[]) => {
    const numbers = args.map(numeric);
    if (many) return numbers.reduce((a, b) => ((name === "Math.min" ? a < b : a > b) ? a : b));
    const fn = functions[name];
    if (!fn) throw Error("不支持的公式函数");
    return bounded(fn(numbers[0] ?? 0n));
  };
}
