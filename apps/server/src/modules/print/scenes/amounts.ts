export const empty = "—";
export function currencyUnit(code: string) {
  return code === "CNY" ? "元" : code === "USD" ? "美元" : code;
}

export function amountText(minor: number | bigint | null | undefined): string {
  if (minor == null) return empty;
  const digits = BigInt(minor).toString().replace(/^-/, "").padStart(3, "0");
  const whole = BigInt(digits.slice(0, -2)).toLocaleString("en-US");
  return `${(minor < 0 ? "-" : "") + whole}.${digits.slice(-2)}`;
}
const digits = "零壹贰叁肆伍陆柒捌玖";
const places = ["", "拾", "佰", "仟"];
const groups = ["", "万", "亿", "万亿"];

/** 从低到高按四位分节，跨节连续空位只读一个零。 */
function integerUpper(whole: string) {
  let result = "";
  let gap = false;
  for (let end = whole.length, group = 0; end > 0; end -= 4, group++) {
    const chunk = whole.slice(Math.max(0, end - 4), end);
    let section = "";
    for (let i = 0; i < chunk.length; i++) {
      const n = Number(chunk[i]);
      if (n === 0) continue;
      if (section && chunk[i - 1] === "0") section += "零";
      section += digits.charAt(n) + places[chunk.length - i - 1];
    }
    if (!section) {
      gap = !!result;
      continue;
    }
    result = section + groups[group] + (gap ? "零" : "") + result;
    gap = chunk.startsWith("0");
  }
  return result || "零";
}

export function amountUpper(minor: number | null | undefined, currency: string): string {
  if (currency !== "CNY" || minor == null) return empty;
  const text = BigInt(minor).toString().replace(/^-/, "").padStart(3, "0");
  const jiao = Number(text.at(-2));
  const fen = Number(text.at(-1));
  const yuan = integerUpper(text.slice(0, -2));
  const tenths = jiao ? `${digits.charAt(jiao)}角` : fen && yuan !== "零" ? "零" : "";
  return `${(minor < 0 ? "负" : "") + yuan}元${tenths}${fen ? `${digits.charAt(fen)}分` : "整"}`;
}
