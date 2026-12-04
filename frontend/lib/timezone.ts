export const APP_TIMEZONE = 'America/New_York';
export const APP_TIMEZONE_LABEL = 'America/New_York (Atlanta — EST / EDT)';

export interface TimeZoneDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = partsFormatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Resolve a valid IANA timezone, falling back to Atlanta (America/New_York).
 */
export function resolveTimeZone(requestedTimeZone?: string | null): string {
  const candidate = (requestedTimeZone || APP_TIMEZONE).trim() || APP_TIMEZONE;
  try {
    getPartsFormatter(candidate);
    return candidate;
  } catch {
    return APP_TIMEZONE;
  }
}

/**
 * Parse strings, Date objects, or naive MySQL UTC timestamps ('YYYY-MM-DD HH:mm:ss') safely.
 */
export function parseValidDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) {
    const d = new Date(`${trimmed.replace(' ', 'T')}Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Extract calendar & wall-clock parts for an instant in the given timezone.
 */
export function getTimeZoneDateParts(
  date: Date,
  timeZone: string = APP_TIMEZONE
): TimeZoneDateParts {
  const tz = resolveTimeZone(timeZone);
  const parts = getPartsFormatter(tz).formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = parseInt(part.value, 10);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Compute the UTC offset string (e.g. '-05:00' or '-04:00') for a Date in the target timezone.
 */
export function getTimeZoneOffsetString(
  date: Date,
  timeZone: string = APP_TIMEZONE
): string {
  const parts = getTimeZoneDateParts(date, timeZone);
  const tzAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const epochSecMs = Math.floor(date.getTime() / 1000) * 1000;
  const diffMinutes = Math.round((tzAsUtc - epochSecMs) / 60000);
  const sign = diffMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(diffMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

/**
 * Convert wall-clock calendar components in the target timezone to a UTC Date instant.
 */
export function zonedPartsToUtcDate(
  parts: { year: number; month: number; day: number; hour?: number; minute?: number; second?: number },
  timeZone: string = APP_TIMEZONE
): Date {
  const tz = resolveTimeZone(timeZone);
  const targetAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0
  );
  let utcEpoch = targetAsUtc;
  for (let i = 0; i < 2; i++) {
    const p = getTimeZoneDateParts(new Date(utcEpoch), tz);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    utcEpoch -= localAsUtc - targetAsUtc;
  }
  return new Date(utcEpoch);
}

/**
 * Parse a date/time input string. Naive date/times without an offset are interpreted in Atlanta (America/New_York).
 */
export function parseDateTimeInTimeZone(
  input: string | Date | null | undefined,
  timeZone: string = APP_TIMEZONE
): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const trimmed = String(input).trim();
  if (!trimmed) return null;

  // Explicit offset (Z or +HH:MM / -HH:MM / +HHMM / -HHMM)
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const m = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = m[4] ? Number(m[4]) : 0;
    const minute = m[5] ? Number(m[5]) : 0;
    const second = m[6] ? Number(m[6]) : 0;
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }
    return zonedPartsToUtcDate({ year, month, day, hour, minute, second }, timeZone);
  }

  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * Format a Date as MySQL UTC datetime string ('YYYY-MM-DD HH:mm:ss').
 */
export function toUtcSqlDatetime(date: Date = new Date()): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Format a timestamp (DB UTC string or Date) as ISO-8601 in the fixed Atlanta timezone.
 */
export function formatIsoInTimeZone(
  dateVal: any,
  timeZone: string = APP_TIMEZONE
): string | null {
  if (!dateVal) return null;
  const d = parseValidDate(dateVal);
  if (!d) return String(dateVal);

  const tz = resolveTimeZone(timeZone);
  const p = getTimeZoneDateParts(d, tz);
  const offset = getTimeZoneOffsetString(d, tz);
  const yyyy = String(p.year).padStart(4, '0');
  const mm = String(p.month).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  const hh = String(p.hour).padStart(2, '0');
  const mi = String(p.minute).padStart(2, '0');
  const ss = String(p.second).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}${offset}`;
}

/**
 * Format a Date/timestamp for <input type="datetime-local"> in Atlanta time ('YYYY-MM-DDTHH:mm').
 */
export function formatDateTimeLocalInTimeZone(
  value: string | Date | null | undefined,
  timeZone: string = APP_TIMEZONE
): string {
  const d = parseValidDate(value);
  if (!d) return '';
  const p = getTimeZoneDateParts(d, timeZone);
  const yyyy = String(p.year).padStart(4, '0');
  const mm = String(p.month).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  const hh = String(p.hour).padStart(2, '0');
  const mi = String(p.minute).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

/**
 * Return exact UTC bounds and formatted label for a calendar day in the target timezone.
 */
export function getTimeZoneDayRangeUtc(
  daysAgo: number = 0,
  timeZone: string = APP_TIMEZONE,
  now: Date = new Date()
): {
  dateStr: string;
  label: string;
  startUtc: string;
  nextDayStartUtc: string;
} {
  const tz = resolveTimeZone(timeZone);
  const todayParts = getTimeZoneDateParts(now, tz);
  const targetDayRef = new Date(
    Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day - daysAgo, 12, 0, 0)
  );
  const year = targetDayRef.getUTCFullYear();
  const month = targetDayRef.getUTCMonth() + 1;
  const day = targetDayRef.getUTCDate();

  const startInstant = zonedPartsToUtcDate({ year, month, day, hour: 0, minute: 0, second: 0 }, tz);
  const nextRef = new Date(Date.UTC(year, month - 1, day + 1, 12, 0, 0));
  const nextStartInstant = zonedPartsToUtcDate(
    {
      year: nextRef.getUTCFullYear(),
      month: nextRef.getUTCMonth() + 1,
      day: nextRef.getUTCDate(),
      hour: 0,
      minute: 0,
      second: 0,
    },
    tz
  );

  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const label = startInstant.toLocaleDateString('en-US', {
    timeZone: tz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  return {
    dateStr,
    label,
    startUtc: toUtcSqlDatetime(startInstant),
    nextDayStartUtc: toUtcSqlDatetime(nextStartInstant),
  };
}

/**
 * Return UTC datetime ('YYYY-MM-DD HH:mm:ss') for the start of day/month/year in the target timezone.
 */
export function getTimeZonePeriodStartUtc(
  requestedTimeZone: string | null | undefined,
  period: 'day' | 'month' | 'year',
  now: Date = new Date()
): string {
  const tz = resolveTimeZone(requestedTimeZone);
  const currentParts = getTimeZoneDateParts(now, tz);
  const targetInstant = zonedPartsToUtcDate(
    {
      year: currentParts.year,
      month: period === 'year' ? 1 : currentParts.month,
      day: period === 'day' ? currentParts.day : 1,
      hour: 0,
      minute: 0,
      second: 0,
    },
    tz
  );
  return toUtcSqlDatetime(targetInstant);
}
