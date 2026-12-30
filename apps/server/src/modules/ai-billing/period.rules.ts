/// <reference lib="esnext.temporal" />
export type TermInput = {
  anchorDay: number;
  startLocalDate: string;
  timezone: string;
  months: number;
};
export type PeriodWindow = {
  ordinal: number;
  startAt: Date;
  endAt: Date;
  localStart: string;
  localEnd: string;
  timezone: string;
};
export function localDateAt(at: Date, timezone: string) {
  return Temporal.Instant.fromEpochMilliseconds(at.getTime())
    .toZonedDateTimeISO(timezone)
    .toPlainDate()
    .toString();
}
export function localMidnight(date: string, timezone: string) {
  return new Date(Temporal.PlainDate.from(date).toZonedDateTime(timezone).epochMilliseconds);
}
export function buildPeriods({
  startLocalDate,
  timezone,
  months,
  anchorDay,
}: TermInput): PeriodWindow[] {
  let start = Temporal.PlainDate.from(startLocalDate);
  return Array.from({ length: months }, (_, index) => {
    const localStart = start.toString();
    start = start.add({ months: 1 }).with({ day: anchorDay });
    const localEnd = start.toString();
    return {
      ordinal: index + 1,
      localStart,
      localEnd,
      timezone,
      startAt: localMidnight(localStart, timezone),
      endAt: localMidnight(localEnd, timezone),
    };
  });
}
