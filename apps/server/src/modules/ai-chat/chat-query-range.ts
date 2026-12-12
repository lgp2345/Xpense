import {
  calendarDateToDayNumber,
  dayNumberToCalendarDate,
  daysInMonth,
  formatCalendarDate,
  parseCalendarDate,
} from "../rental/contract-date.rules.js";

type DateRange = { startDate: string; endDate: string };
type TimeIntent =
  | { kind: "recent"; days: number }
  | { kind: "month"; offset: -1 | 0 | 1 }
  | ({ kind: "explicit" } & DateRange);

/** 调用方传入对应业务日历的今天，区间包含首尾两日。 */
export function resolveRange(intent: TimeIntent, today: string): DateRange {
  const date = parseCalendarDate(today);
  if (intent.kind === "explicit") {
    const { startDate, endDate } = intent;
    parseCalendarDate(startDate);
    parseCalendarDate(endDate);
    if (startDate > endDate) throw new RangeError("起始日期晚于结束日期");
    return { startDate, endDate };
  }
  if (intent.kind === "month") {
    const index = date.month - 1 + intent.offset;
    const year = date.year + Math.floor(index / 12),
      month = ((index + 12) % 12) + 1;
    return {
      startDate: formatCalendarDate({ year, month, day: 1 }),
      endDate: formatCalendarDate({ year, month, day: daysInMonth(year, month) }),
    };
  }
  if (!Number.isSafeInteger(intent.days) || intent.days < 1)
    throw new RangeError("天数必须为正整数");
  return {
    startDate: formatCalendarDate(
      dayNumberToCalendarDate(calendarDateToDayNumber(date) - intent.days + 1),
    ),
    endDate: today,
  };
}
