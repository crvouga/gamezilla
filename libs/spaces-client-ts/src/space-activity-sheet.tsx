import {
  type SpaceFeedItem,
  spaceFeedAboutPeople,
} from '@libs/spaces-shared-ts/space-feed';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, createSignal } from 'solid-js';
import {
  type SpaceActivityDay,
  type SpaceActivityFilter,
  SpaceActivitySheetView,
} from './space-activity-sheet-view';
import { feedDayKey, formatFeedDay, formatFeedTime } from './space-feed-time';
import type { SpaceFeedLine } from './use-space-feed-words';

export const SPACE_ACTIVITY_PAGE = 100;

export function filterFeed(
  items: readonly SpaceFeedItem[],
  filter: SpaceActivityFilter
): readonly SpaceFeedItem[] {
  if (filter === 'all') return items;
  return items.filter(
    (item) => spaceFeedAboutPeople(item.event) === (filter === 'people')
  );
}

export type SpaceActivitySheetProps = {
  readonly items: readonly SpaceFeedItem[];
  readonly describe: (item: SpaceFeedItem) => SpaceFeedLine;
  readonly onClose: () => void;
};

export type SpaceActivityPages = {
  readonly days: Accessor<readonly SpaceActivityDay[]>;
  readonly earlier: Accessor<number>;
  readonly showEarlier: () => void;
  readonly firstPage: () => void;
};

export function useSpaceActivityPages(
  items: Accessor<readonly SpaceFeedItem[]>,
  describe: (item: SpaceFeedItem) => SpaceFeedLine
): SpaceActivityPages {
  const { i18n } = useLingui();
  const [pages, setPages] = createSignal(1);
  const shown = createMemo(() =>
    items()
      .slice(-pages() * SPACE_ACTIVITY_PAGE)
      .reverse()
  );
  const days = createMemo((): readonly SpaceActivityDay[] => {
    const locale = i18n().locale;
    const out: {
      key: string;
      label: string;
      rows: SpaceActivityDay['rows'][number][];
    }[] = [];
    for (const item of shown()) {
      const key = feedDayKey(item.at);
      let day = out.at(-1);
      if (day === undefined || day.key !== key) {
        day = { key, label: formatFeedDay(item.at, locale), rows: [] };
        out.push(day);
      }
      const words = describe(item);
      day.rows.push({
        id: item.id,
        text: words.text,
        time: formatFeedTime(item.at, locale),
        icon: words.icon,
        tone: words.tone,
      });
    }
    return out;
  });
  return {
    days,
    earlier: () => Math.max(0, items().length - shown().length),
    showEarlier: () => setPages((count) => count + 1),
    firstPage: () => setPages(1),
  };
}

export function SpaceActivitySheet(
  props: SpaceActivitySheetProps
): JSX.Element {
  const [filter, setFilter] = createSignal<SpaceActivityFilter>('all');
  const matching = createMemo(() => filterFeed(props.items, filter()));
  const activity = useSpaceActivityPages(matching, (item) =>
    props.describe(item)
  );
  return (
    <SpaceActivitySheetView
      days={activity.days()}
      filter={filter()}
      onFilter={(next) => {
        setFilter(next);
        activity.firstPage();
      }}
      earlier={activity.earlier()}
      onShowEarlier={activity.showEarlier}
      onClose={props.onClose}
    />
  );
}
