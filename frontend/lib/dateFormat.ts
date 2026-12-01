export interface DayGroup<T> {
  dayKey: string;
  label: string;
  items: T[];
}

export function parseValidDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Local calendar key ('YYYY-MM-DD') so midnight boundaries follow the user's local timezone.
 */
export function getLocalDayKey(value?: string | Date | null): string {
  const d = parseValidDate(value);
  if (!d) return 'undated';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalDayDiff(target: Date, now: Date = new Date()): number {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((todayMidnight - targetMidnight) / 86400000);
}

/**
 * Format a day divider label like WhatsApp: Today, Yesterday, Weekday (within 7 days), or '20 Nov 2026'.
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
    return d.toLocaleDateString(undefined, { weekday: 'long' });
  }

  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatWhatsAppTime(value?: string | Date | null): string {
  const d = parseValidDate(value);
  if (!d) return '';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Format chat list row timestamp like WhatsApp: '11:43 PM' today, 'Yesterday', weekday, or short date.
 */
export function formatWhatsAppListTimestamp(value?: string | Date | null): string {
  const d = parseValidDate(value);
  if (!d) return '';

  const diffDays = getLocalDayDiff(d);
  if (diffDays === 0) return formatWhatsAppTime(d);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays >= 2 && diffDays <= 6) {
    return d.toLocaleDateString(undefined, { weekday: 'long' });
  }

  return d.toLocaleDateString([], {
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
 * Bucket items sequentially by local calendar day while preserving their existing order.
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
