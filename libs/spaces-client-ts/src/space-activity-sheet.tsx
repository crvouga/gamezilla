import {
  type SpaceFeedItem,
  spaceFeedAboutPeople,
} from '@libs/spaces-shared-ts/space-feed';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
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

export function SpaceActivitySheet(
  props: SpaceActivitySheetProps
): JSX.Element {
  const { i18n } = useLingui();
  const [filter, setFilter] = createSignal<SpaceActivityFilter>('all');
  const [pages, setPages] = createSignal(1);
  const matching = createMemo(() => filterFeed(props.items, filter()));
  const shown = createMemo(() =>
    matching()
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
      const words = props.describe(item);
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
  return (
    <SpaceActivitySheetView
      days={days()}
      filter={filter()}
      onFilter={(next) => {
        setFilter(next);
        setPages(1);
      }}
      earlier={Math.max(0, matching().length - shown().length)}
      onShowEarlier={() => setPages((count) => count + 1)}
      onClose={props.onClose}
    />
  );
}
