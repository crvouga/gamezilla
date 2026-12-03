import type { Notification, NotificationSection } from './notification';

const DAY_MS = 24 * 60 * 60 * 1000;

export type CalendarDay = (epochMs: number) => number;

export const utcCalendarDay: CalendarDay = (epochMs) =>
  Math.floor(epochMs / DAY_MS);

function sectionKeyForDate(
  iso: string,
  now: () => number,
  calendarDay: CalendarDay
): string {
  const created = Date.parse(iso);
  if (!Number.isFinite(created)) return 'earlier';
  const diffDays = calendarDay(now()) - calendarDay(created);
  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return 'this_week';
  return 'earlier';
}

export const NEEDS_YOU_SECTION_KEY = 'needs_you';

const SECTION_TITLES: Record<string, string> = {
  [NEEDS_YOU_SECTION_KEY]: 'Needs you',
  today: 'Today',
  yesterday: 'Yesterday',
  this_week: 'This week',
  earlier: 'Earlier',
};

export function notificationNeedsYou(item: Notification): boolean {
  if (item.category !== 'action_required') return false;
  if (!item.isActive || item.isArchived || item.isDismissed) return false;
  return (
    item.actions.length === 0 ||
    item.actions.some((action) => action.disabled !== true)
  );
}

export const TIME_CRITICAL_PRIORITY = 20;

export function notificationTimeCritical(item: Notification): boolean {
  return item.priority >= TIME_CRITICAL_PRIORITY && notificationNeedsYou(item);
}

export function compareNeedsYou(a: Notification, b: Notification): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

export function buildNotificationSections(
  items: readonly Notification[],
  now: () => number,
  calendarDay: CalendarDay,
  titleForKey: (key: string) => string = (key) => SECTION_TITLES[key] ?? key
): readonly NotificationSection[] {
  const buckets = new Map<string, Notification[]>();
  for (const item of items) {
    const key = notificationNeedsYou(item)
      ? NEEDS_YOU_SECTION_KEY
      : sectionKeyForDate(item.createdAt, now, calendarDay);
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }
  const order = [
    NEEDS_YOU_SECTION_KEY,
    'today',
    'yesterday',
    'this_week',
    'earlier',
  ];
  const sections: NotificationSection[] = [];
  for (const key of order) {
    const bucket = buckets.get(key);
    if (bucket === undefined || bucket.length === 0) continue;
    sections.push({
      key,
      title: titleForKey(key),
      items:
        key === NEEDS_YOU_SECTION_KEY
          ? [...bucket].sort(compareNeedsYou)
          : bucket,
    });
  }
  return sections;
}
