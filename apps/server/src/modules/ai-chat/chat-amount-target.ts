import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

/** 金额差值按分，百分比和倍数按十进制定点计算，预览后仅保存绝对目标。 */
export const adjustmentSchema = z.strictObject({
  mode: z.enum(["delta", "percent", "factor"]),
  value: z.number().finite(),
});
export function computeTarget({
  baseMinor,
  mode,
  value,
}: z.output<typeof adjustmentSchema> & { baseMinor: number }) {
  const invalid = () => new BadRequestException("金额超出范围或精度不合法");
  if (
    !Number.isSafeInteger(baseMinor) ||
    baseMinor <= 0 ||
    !/^(-?\d+)(\.\d{1,6})?$/.test(String(value)) ||
    (mode === "delta" && !Number.isSafeInteger(value))
  )
    throw invalid();
  const [whole, fraction = ""] = String(value).split(".");
  const scaled = BigInt(`${whole}${fraction}`),
    scale = 10n ** BigInt(fraction.length),
    base = BigInt(baseMinor);
  const denominator = mode === "percent" ? 100n * scale : scale;
  const numerator =
    mode === "delta" ? base + scaled : base * (mode === "percent" ? denominator + scaled : scaled);
  const amount = Number((numerator + denominator / 2n) / denominator);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw invalid();
  return amount;
}
