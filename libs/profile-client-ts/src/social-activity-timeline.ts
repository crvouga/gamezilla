// @io-wall-ok locale
import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import type { ActivityPostKind } from '@libs/profile-shared-ts/social-types';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  CircleCheckIcon,
  CrownIcon,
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
import type { TimelineTone } from '@pkgs/ui-root-client-ts/timeline';

export type ActivityDayGroup = {
  readonly key: string;
  readonly dateLabel: string;
  readonly items: readonly ActivityFeedItem[];
};

const KIND_TONE: Readonly<Record<ActivityFeedItem['kind'], TimelineTone>> = {
  lesson: 'success',
  puzzle: 'success',
  publication: 'info',
  joined: 'info',
  match: 'neutral',
  friendship: 'neutral',
  space: 'neutral',
  space_joined: 'neutral',
  post: 'info',
};

const POST_TONE: Readonly<Record<ActivityPostKind, TimelineTone>> = {
  status: 'info',
  lfg: 'brand',
  milestone: 'warning',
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

function formatDayLabel(createdAt: string, locale: string): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(d);
}

export function formatTimeLabel(createdAt: string, locale: string): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(d);
}

export function groupActivityByDay(
  items: readonly ActivityFeedItem[],
  locale: string
): readonly ActivityDayGroup[] {
  const groups: {
    readonly key: string;
    readonly dateLabel: string;
    readonly items: ActivityFeedItem[];
  }[] = [];
  for (const item of items) {
    const dateLabel = formatDayLabel(item.createdAt, locale);
    const previous = groups.at(-1);
    if (previous !== undefined && previous.dateLabel === dateLabel) {
      previous.items.push(item);
    } else {
      groups.push({
        key: `${dateLabel || 'undated'}:${String(groups.length)}`,
        dateLabel,
        items: [item],
      });
    }
  }
  return groups;
}

export function timelineEntryTone(item: ActivityFeedItem): TimelineTone {
  if (item.kind === 'match' && item.matchResult === 'won') return 'warning';
  if (item.kind === 'post' && item.postKind !== null) {
    return POST_TONE[item.postKind];
  }
  return KIND_TONE[item.kind];
}

export function timelineEntryIcon(item: ActivityFeedItem): IconComponent {
  if (item.kind === 'match' && item.matchResult === 'won') return CrownIcon;
  if (item.kind === 'post' && item.postKind !== null) {
    return POST_ICON[item.postKind];
  }
  return KIND_ICON[item.kind];
}
