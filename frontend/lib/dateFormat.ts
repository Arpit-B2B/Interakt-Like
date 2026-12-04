import {
  APP_TIMEZONE,
  getTimeZoneDateParts,
  parseValidDate,
} from './timezone';

export { parseValidDate };

export interface DayGroup<T> {
  dayKey: string;
  label: string;
  items: T[];
}

/**
 * Atlanta (America/New_York) calendar key ('YYYY-MM-DD') so midnight boundaries follow Atlanta time.
 */
export function getLocalDayKey(value?: string | Date | null): string {
  const d = parseValidDate(value);
  if (!d) return 'undated';
  const parts = getTimeZoneDateParts(d, APP_TIMEZONE);
  const y = String(parts.year).padStart(4, '0');
  const m = String(parts.month).padStart(2, '0');
  const day = String(parts.day).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalDayDiff(target: Date, now: Date = new Date()): number {
  const nowParts = getTimeZoneDateParts(now, APP_TIMEZONE);
  const targetParts = getTimeZoneDateParts(target, APP_TIMEZONE);
  const todayMidnight = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  const targetMidnight = Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day);
  return Math.round((todayMidnight - targetMidnight) / 86400000);
}

/**
 * Format a date string in Atlanta (America/New_York) timezone.
 */
export function formatDateInAppTz(
  value?: string | Date | null,
  options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }
): string {
  const d = parseValidDate(value);
  if (!d) return '';
  return d.toLocaleDateString('en-US', {
    ...options,
    timeZone: APP_TIMEZONE,
  });
}

/**
 * Format a time string in Atlanta (America/New_York) timezone.
 */
export function formatTimeInAppTz(
  value?: string | Date | null,
  options: Intl.DateTimeFormatOptions = {
    hour: 'numeric',
    minute: '2-digit',
  }
): string {
  const d = parseValidDate(value);
  if (!d) return '';
  return d.toLocaleTimeString('en-US', {
    ...options,
    timeZone: APP_TIMEZONE,
  });
}

/**
 * Format a date+time string in Atlanta (America/New_York) timezone.
 */
export function formatDateTimeInAppTz(
  value?: string | Date | null,
  options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }
): string {
  const d = parseValidDate(value);
  if (!d) return '';
  return d.toLocaleString('en-US', {
    ...options,
    timeZone: APP_TIMEZONE,
  });
}

/**
 * Format a day divider label like WhatsApp in Atlanta time: Today, Yesterday, Weekday (within 7 days), or 'Nov 20, 2026'.
 */
export function formatWhatsAppDayLabel(
  value?: string | Date | null,
  fallbackLabel = 'Earlier'
): string {
  const d = parseValidDate(value);
  if (!d) return fallbackLabel;

  const diffDays = getLocalDayDiff(d);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays >= 2 && diffDays <= 6) {
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: APP_TIMEZONE,
    });
  }

  return formatDateInAppTz(d, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatWhatsAppTime(value?: string | Date | null): string {
  return formatTimeInAppTz(value, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Format chat list row timestamp like WhatsApp in Atlanta time: '11:43 PM' today, 'Yesterday', weekday, or short date.
 */
export function formatWhatsAppListTimestamp(value?: string | Date | null): string {
  const d = parseValidDate(value);
  if (!d) return '';

  const diffDays = getLocalDayDiff(d);
  if (diffDays === 0) return formatWhatsAppTime(d);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays >= 2 && diffDays <= 6) {
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: APP_TIMEZONE,
    });
  }

  return formatDateInAppTz(d, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatWhatsAppFullDateTime(value?: string | Date | null): string {
  const d = parseValidDate(value);
  if (!d) return '';
  const day = formatWhatsAppDayLabel(d);
  const time = formatWhatsAppTime(d);
  return time ? `${day}, ${time}` : day;
}

/**
 * Bucket items sequentially by Atlanta calendar day while preserving their existing order.
 */
export function groupItemsByLocalDay<T>(
  items: T[],
  getDate: (item: T) => string | Date | null | undefined,
  fallbackLabel = 'Earlier'
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  let currentGroup: DayGroup<T> | null = null;

  for (const item of items) {
    const rawDate = getDate(item);
    const dayKey = getLocalDayKey(rawDate);
    if (!currentGroup || currentGroup.dayKey !== dayKey) {
      currentGroup = {
        dayKey,
        label: dayKey === 'undated' ? fallbackLabel : formatWhatsAppDayLabel(rawDate, fallbackLabel),
        items: [],
      };
      groups.push(currentGroup);
    }
    currentGroup.items.push(item);
  }

  return groups;
}
