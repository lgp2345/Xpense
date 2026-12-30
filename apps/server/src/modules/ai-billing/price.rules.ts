/// <reference lib="esnext.temporal" />
import { z } from "zod";

const rate = z.string().regex(/^\d{1,12}(?:\.\d{1,8})?$/);
const rates = z.strictObject({ rateHit: rate, rateMiss: rate, rateOutput: rate });
export type Rates = z.output<typeof rates>;
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const windowSchema = rates.extend({ weekday: z.int().min(1).max(7), start: time, end: time });
type Window = z.output<typeof windowSchema>;
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
function bounds(w: Window) {
  const start = (w.weekday - 1) * 1440 + minutes(w.start);
  const duration = (minutes(w.end) - minutes(w.start) + 1440) % 1440;
  return { start, duration };
}
const covers = (w: Window, m: number) => {
  const { start, duration } = bounds(w);
  return (m - start + 10080) % 10080 < duration;
};
/** 价格版本按模型时区匹配，跨午夜按每周分钟数检查重叠。 */
export const priceSchema = rates
  .extend({
    provider: z.string().trim().toLowerCase().min(1).max(255),
    model: z.string().trim().min(1).max(256),
    timeZone: z.string().refine((timeZone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone });
        return true;
      } catch {
        return false;
      }
    }),
    effectiveAt: z.iso.datetime({ offset: true }),
    windows: z.array(windowSchema).max(128),
  })
  .refine((p) =>
    p.windows.every(
      (w, i) =>
        bounds(w).duration > 0 &&
        !p.windows.some((other, j) => j !== i && covers(other, bounds(w).start)),
    ),
  );
export type PriceInput = z.output<typeof priceSchema>;
export function matchRate(
  p: Pick<PriceInput, "timeZone" | "windows" | keyof Rates>,
  time: Date,
): Rates {
  const at = Temporal.Instant.fromEpochMilliseconds(time.getTime()).toZonedDateTimeISO(p.timeZone);
  const minute = (at.dayOfWeek - 1) * 1440 + at.hour * 60 + at.minute;
  const { rateHit, rateMiss, rateOutput } = p.windows.find((w) => covers(w, minute)) ?? p;
  return { rateHit, rateMiss, rateOutput };
}
