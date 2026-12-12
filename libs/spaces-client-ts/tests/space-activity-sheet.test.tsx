import { afterEach, expect, mock, test } from 'bun:test';
import {
  filterFeed,
  SPACE_ACTIVITY_PAGE,
  SpaceActivitySheet,
} from '@libs/spaces-client-ts/space-activity-sheet';
import type {
  SpaceFeedEvent,
  SpaceFeedItem,
} from '@libs/spaces-shared-ts/space-feed';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ActivityIcon } from '@pkgs/ui-root-client-ts/icons';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

const DAY = 24 * 60 * 60 * 1000;
const NOON = Date.UTC(2026, 5, 10, 12, 0, 0);

function item(
  seq: number,
  event: SpaceFeedEvent,
  at = NOON + seq
): SpaceFeedItem {
  return { id: `${seq}:0`, seq, at, actorId: null, event };
}

const describe = (each: SpaceFeedItem) => ({
  text: `${each.event.kind} #${each.seq}`,
  icon: ActivityIcon,
  tone: 'neutral' as const,
  pill: 'arrival' as const,
});

function open(items: readonly SpaceFeedItem[], onClose = mock()) {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <SpaceActivitySheet
            items={items}
            describe={describe}
            onClose={onClose}
          />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return onClose;
}

const rows = () =>
  screen
    .getByTestId(Handles.spaceActivityList)
    .querySelectorAll('[data-component="TimelineEntry"]')
    .values()
    .map((row) => row.textContent ?? '')
    .toArray();

test('with nothing yet it says so', () => {
  open([]);
  expect(screen.getByRole('dialog', { name: 'Space activity' })).toBeDefined();
  expect(screen.getByText('Nothing here yet')).toBeDefined();
  expect(screen.queryByTestId(Handles.spaceActivityList)).toBeNull();
});

test('the history reads as a dense feed, not a spaced-out timeline', () => {
  open([item(1, { kind: 'game-started' })]);
  expect(
    screen.getByTestId(Handles.spaceActivityList).getAttribute('data-density')
  ).toBe('compact');
});

test('the whole history is one feed, newest first, grouped under its days', () => {
  open([
    item(1, { kind: 'joined', personId: 'a' }, NOON - DAY),
    item(2, { kind: 'game-started' }, NOON),
    item(3, { kind: 'left', personId: 'a' }, NOON + 1000),
  ]);
  const list = rows();
  expect(list).toHaveLength(3);
  expect(list[0]).toContain('left #3');
  expect(list[1]).toContain('game-started #2');
  expect(list[2]).toContain('joined #1');
  expect(
    screen.getByTestId(Handles.spaceActivityList).querySelectorAll('h3')
  ).toHaveLength(2);
});

test('People and Games each keep their own, and All brings everything back', () => {
  const items = [
    item(1, { kind: 'joined', personId: 'a' }),
    item(2, { kind: 'game-started' }),
    item(3, { kind: 'game-move', personId: 'a', move: 'e4', moves: 1 }),
    item(4, { kind: 'renamed', title: 'x' }),
  ];
  expect(filterFeed(items, 'people').map((each) => each.seq)).toEqual([1, 4]);
  expect(filterFeed(items, 'games').map((each) => each.seq)).toEqual([2, 3]);
  expect(filterFeed(items, 'all')).toBe(items);
  open(items);
  fireEvent.click(screen.getByRole('tab', { name: 'Games' }));
  flush();
  expect(rows()).toHaveLength(2);
  fireEvent.click(screen.getByRole('tab', { name: 'People' }));
  flush();
  expect(rows()).toHaveLength(2);
  fireEvent.click(screen.getByRole('tab', { name: 'All' }));
  flush();
  expect(rows()).toHaveLength(4);
});

test('a long history shows its newest page and offers earlier ones', () => {
  const items = Array.from({ length: SPACE_ACTIVITY_PAGE + 30 }, (_, index) =>
    item(index + 1, { kind: 'game-started' })
  );
  open(items);
  expect(rows()).toHaveLength(SPACE_ACTIVITY_PAGE);
  expect(rows()[0]).toContain(`#${SPACE_ACTIVITY_PAGE + 30}`);
  fireEvent.click(screen.getByTestId(Handles.spaceActivityEarlier));
  flush();
  expect(rows()).toHaveLength(SPACE_ACTIVITY_PAGE + 30);
  expect(screen.queryByTestId(Handles.spaceActivityEarlier)).toBeNull();
});

test('closing the sheet closes it', () => {
  const close = open([item(1, { kind: 'ended' })]);
  fireEvent.click(screen.getByTestId(Handles.spaceActivityClose));
  expect(close).toHaveBeenCalledTimes(1);
});
