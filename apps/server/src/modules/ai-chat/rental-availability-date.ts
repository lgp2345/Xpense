import {
  calendarDateToDayNumber,
  dayNumberToCalendarDate,
  daysInMonth,
  formatCalendarDate,
  parseCalendarDate,
} from "../rental/contract-date.rules.js";

/** 按组织本地今天解析常见日历范围，歧义或无效输入返回空值要求澄清。 */
export function resolveAvailabilityDateRange(
  userMessage: string,
  organizationToday: string,
): { startDate: string; endDate: string } | undefined {
  const today = parseCalendarDate(organizationToday);
  const fullDatePattern = /(?:^|[^0-9])(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/g;
  let explicitDates: string[];
  try {
    explicitDates = [...userMessage.matchAll(fullDatePattern)].map((match) => {
      const date = formatCalendarDate({
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
      });
      parseCalendarDate(date);
      return date;
    });
  } catch {
    return undefined;
  }
  if (explicitDates.length > 0) {
    if (explicitDates.length === 1 && /(?:到|至|之间|through|between)/i.test(userMessage)) {
      return undefined;
    }
    if (/(?:本月|这个月|当月|下个月|下月|this month|next month)/i.test(userMessage)) {
      return undefined;
    }
    const startDate = explicitDates[0];
    const endDate = explicitDates[1] ?? startDate;
    if (!startDate || !endDate) return undefined;
    return startDate <= endDate ? { startDate, endDate } : undefined;
  }

  const thisMonth = /(?:本月|这个月|当月|this month)/i.test(userMessage);
  const nextMonth = /(?:下个月|下月|next month)/i.test(userMessage);
  if (thisMonth && nextMonth) return undefined;
  if (thisMonth || nextMonth) {
    const absoluteMonth = today.month - 1 + Number(nextMonth);
    const year = today.year + Math.floor(absoluteMonth / 12);
    const month = (absoluteMonth % 12) + 1;
    return {
      startDate: formatCalendarDate({ year, month, day: 1 }),
      endDate: formatCalendarDate({ year, month, day: daysInMonth(year, month) }),
    };
  }

  const monthMatches = [...userMessage.matchAll(/(\d{4})[-/年](\d{1,2})月?/g)].map((match) => ({
    year: Number(match[1]),
    month: Number(match[2]),
  }));
  const distinctMonths = new Set(monthMatches.map(({ year, month }) => `${year}-${month}`));
  if (distinctMonths.size === 1) {
    const [month] = monthMatches;
    if (month && month.year >= 1 && month.year <= 9999 && month.month >= 1 && month.month <= 12) {
      return {
        startDate: formatCalendarDate({ year: month.year, month: month.month, day: 1 }),
        endDate: formatCalendarDate({
          year: month.year,
          month: month.month,
          day: daysInMonth(month.year, month.month),
        }),
      };
    }
  }

  const daysMatch = /(?:未来|接下来|接下来的|future)\s*(\d{1,2})\s*天/i.exec(userMessage);
  if (daysMatch) {
    const days = Number(daysMatch[1]);
    if (days < 1 || days > 90) return undefined;
    const startDay = calendarDateToDayNumber(today);
    return {
      startDate: organizationToday,
      endDate: formatCalendarDate(dayNumberToCalendarDate(startDay + days - 1)),
    };
  }
  if (/(?:未来一周|接下来一周|next week)/i.test(userMessage)) {
    const startDay = calendarDateToDayNumber(today);
    return {
      startDate: organizationToday,
      endDate: formatCalendarDate(dayNumberToCalendarDate(startDay + 6)),
    };
  }
  return undefined;
}
