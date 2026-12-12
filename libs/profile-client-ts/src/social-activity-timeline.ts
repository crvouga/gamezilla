// @io-wall-ok locale
import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import type { ActivityPostKind } from '@libs/profile-shared-ts/social-types';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  CircleCheckIcon,
  DoorOpenIcon,
  FlagIcon,
  FlameIcon,
  Gamepad2Icon,
  HouseIcon,
  LightbulbIcon,
  QuoteIcon,
  SquarePenIcon,
  UserPlusIcon,
} from '@pkgs/ui-root-client-ts/icons';
import {
  type BoundedCache,
  createBoundedCache,
} from '@pkgs/ui-root-shared-ts/bounded-cache';

export type ActivityCluster = {
  readonly key: string;
  readonly lead: ActivityFeedItem;
  readonly items: readonly ActivityFeedItem[];
};

export type ActivityDayGroup = {
  readonly key: string;
  readonly dateLabel: string;
  readonly clusters: readonly ActivityCluster[];
};

const KIND_ICON: Readonly<Record<ActivityFeedItem['kind'], IconComponent>> = {
  lesson: CircleCheckIcon,
  puzzle: LightbulbIcon,
  publication: SquarePenIcon,
  match: Gamepad2Icon,
  friendship: UserPlusIcon,
  space: HouseIcon,
  space_joined: DoorOpenIcon,
  joined: FlagIcon,
  post: QuoteIcon,
};

const POST_ICON: Readonly<Record<ActivityPostKind, IconComponent>> = {
  status: QuoteIcon,
  lfg: Gamepad2Icon,
  milestone: FlameIcon,
};

const dayFormats = createBoundedCache<string, Intl.DateTimeFormat>(4);
const timeFormats = createBoundedCache<string, Intl.DateTimeFormat>(4);

function cachedFormat(
  cache: BoundedCache<string, Intl.DateTimeFormat>,
  locale: string,
  create: (locale: string) => Intl.DateTimeFormat
): Intl.DateTimeFormat {
  const cached = cache.get(locale);
  if (cached !== undefined) return cached;
  const format = create(locale);
  cache.set(locale, format);
  return format;
}

function formatDayLabel(createdAt: string, locale: string): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return cachedFormat(
    dayFormats,
    locale,
    (l) => new Intl.DateTimeFormat(l, { dateStyle: 'medium' })
  ).format(d);
}

export function formatTimeLabel(createdAt: string, locale: string): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return cachedFormat(
    timeFormats,
    locale,
    (l) => new Intl.DateTimeFormat(l, { timeStyle: 'short' })
  ).format(d);
}

function clusterKey(item: ActivityFeedItem): string | null {
  switch (item.kind) {
    case 'post':
    case 'joined':
      return null;
    case 'friendship':
    case 'space':
    case 'space_joined':
      return item.kind;
    default:
      return `${item.kind}:${item.gameId ?? ''}`;
  }
}

type MutableCluster = {
  readonly key: string;
  readonly lead: ActivityFeedItem;
  readonly items: ActivityFeedItem[];
};

function clusterDay(
  items: readonly ActivityFeedItem[]
): readonly ActivityCluster[] {
  const clusters: MutableCluster[] = [];
  const byKey = new Map<string, MutableCluster>();
  for (const item of items) {
    const key = clusterKey(item);
    const existing = key === null ? undefined : byKey.get(key);
    if (existing !== undefined) {
      existing.items.push(item);
      continue;
    }
    const cluster = { key: key ?? item.id, lead: item, items: [item] };
    clusters.push(cluster);
    if (key !== null) byKey.set(key, cluster);
  }
  return clusters;
}

export function groupActivityByDay(
  items: readonly ActivityFeedItem[],
  locale: string
): readonly ActivityDayGroup[] {
  const days: {
    readonly dateLabel: string;
    readonly items: ActivityFeedItem[];
  }[] = [];
  for (const item of items) {
    const dateLabel = formatDayLabel(item.createdAt, locale);
    const previous = days.at(-1);
    if (previous !== undefined && previous.dateLabel === dateLabel) {
      previous.items.push(item);
    } else {
      days.push({ dateLabel, items: [item] });
    }
  }
  return days.map((day, index) => ({
    key: `${day.dateLabel || 'undated'}:${String(index)}`,
    dateLabel: day.dateLabel,
    clusters: clusterDay(day.items),
  }));
}

export function timelineEntryIcon(item: ActivityFeedItem): IconComponent {
  if (item.kind === 'post' && item.postKind !== null) {
    return POST_ICON[item.postKind];
  }
  return KIND_ICON[item.kind];
}
