import { fixed8 as units } from "./cost.rules.js";

function rounded(n: bigint, d: bigint) {
  const abs = (v: bigint) => (v < 0n ? -v : v);
  const v = (abs(n) + abs(d) / 2n) / abs(d);
  return (
    (n < 0n !== d < 0n && v !== 0n ? "-" : "") +
    String(v / 100n) +
    "." +
    String(v % 100n).padStart(2, "0")
  );
}
export function margin(revenueFen: string, calculated: string, estimated: string) {
  const revenue = BigInt(revenueFen) * 1000000n;
  const profit = revenue - units(calculated) - units(estimated);
  return {
    margin: rounded(profit, 1000000n),
    marginRate: revenue === 0n ? null : rounded(profit * 10000n, revenue),
  };
}
export function yuan(amount: string | null) {
  return amount === null ? null : rounded(units(amount), 1000000n);
}
export function fen(value: string) {
  return rounded(BigInt(value), 1n);
}
