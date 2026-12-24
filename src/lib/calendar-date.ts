export type CalendarDate = string & { readonly __brand: "CalendarDate" };
export type CalendarMonth = string & { readonly __brand: "CalendarMonth" };

const CALENDAR_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const CALENDAR_MONTH_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

const shanghaiDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function pad4(value: number): string {
  return String(value).padStart(4, "0");
}

function formatUtcDateParts(year: number, month: number, day: number): CalendarDate {
  const formatted = `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
  if (!isCalendarDate(formatted)) {
    throw new Error(`Invalid calendar date parts: ${formatted}`);
  }
  return formatted;
}

export function isCalendarDate(value: string): value is CalendarDate {
  const match = CALENDAR_DATE_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function parseCalendarDate(value: string): CalendarDate | null {
  const trimmed = value.trim();
  return isCalendarDate(trimmed) ? trimmed : null;
}

export function isCalendarMonth(value: string): value is CalendarMonth {
  return CALENDAR_MONTH_REGEX.test(value);
}

export function parseCalendarMonth(value: string): CalendarMonth | null {
  const trimmed = value.trim();
  return isCalendarMonth(trimmed) ? trimmed : null;
}

export function getShanghaiToday(now: Date = new Date()): CalendarDate {
  const parts = shanghaiDateFormatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  const formatted = `${year}-${month}-${day}`;
  if (!isCalendarDate(formatted)) {
    throw new Error(`Unexpected Asia/Shanghai date format: ${formatted}`);
  }
  return formatted;
}

export function getShanghaiCurrentMonth(now: Date = new Date()): CalendarMonth {
  const month = getShanghaiToday(now).slice(0, 7);
  if (!isCalendarMonth(month)) {
    throw new Error(`Unexpected Asia/Shanghai month format: ${month}`);
  }
  return month;
}

export function addCalendarDays(date: CalendarDate, deltaDays: number): CalendarDate {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatUtcDateParts(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate()
  );
}

export function shiftCalendarMonth(month: CalendarMonth, deltaMonths: number): CalendarMonth {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  const shifted = new Date(Date.UTC(year, monthIndex + deltaMonths, 1));
  const formatted = `${pad4(shifted.getUTCFullYear())}-${pad2(shifted.getUTCMonth() + 1)}`;
  if (!isCalendarMonth(formatted)) {
    throw new Error(`Invalid shifted calendar month: ${formatted}`);
  }
  return formatted;
}

export interface CalendarMonthBounds {
  year: number;
  monthNumber: number;
  firstDay: CalendarDate;
  lastDay: CalendarDate;
  daysInMonth: number;
  firstWeekdayMon0: number;
}

export function getMonthBounds(month: CalendarMonth): CalendarMonthBounds {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const firstUtc = new Date(Date.UTC(year, monthNumber - 1, 1));
  const lastUtc = new Date(Date.UTC(year, monthNumber, 0));
  const daysInMonth = lastUtc.getUTCDate();
  const firstWeekdayMon0 = (firstUtc.getUTCDay() + 6) % 7;

  return {
    year,
    monthNumber,
    firstDay: formatUtcDateParts(year, monthNumber, 1),
    lastDay: formatUtcDateParts(year, monthNumber, daysInMonth),
    daysInMonth,
    firstWeekdayMon0,
  };
}

export function getMonthCalendarDates(month: CalendarMonth): CalendarDate[] {
  const { year, monthNumber, daysInMonth } = getMonthBounds(month);
  const dates: CalendarDate[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    dates.push(formatUtcDateParts(year, monthNumber, day));
  }
  return dates;
}

export function getSoonAvailabilityWindow(
  today: CalendarDate = getShanghaiToday()
): { startDate: CalendarDate; endDate: CalendarDate } {
  return {
    startDate: today,
    endDate: addCalendarDays(today, 6),
  };
}

export function isDateOccupied(
  date: CalendarDate,
  spans: readonly { startDate: string; endDate: string }[]
): boolean {
  for (const span of spans) {
    if (span.startDate <= date && date <= span.endDate) {
      return true;
    }
  }
  return false;
}

export function formatChineseMonthLabel(month: CalendarMonth): string {
  const year = month.slice(0, 4);
  const monthNumber = Number(month.slice(5, 7));
  return `${year}年${monthNumber}月`;
}
