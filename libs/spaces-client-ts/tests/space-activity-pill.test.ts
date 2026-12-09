import { expect, test } from 'bun:test';
import {
  createActivityWatch,
  newestToTell,
  spaceFeedItemIsMine,
} from '@libs/spaces-client-ts/use-space-activity-pill';
import type {
  SpaceFeedEvent,
  SpaceFeedItem,
} from '@libs/spaces-shared-ts/space-feed';

function item(
  seq: number,
  event: SpaceFeedEvent,
  actorId: string | null = null
): SpaceFeedItem {
  return { id: `${seq}:0`, seq, at: seq * 1000, actorId, event };
}

const bobJoined = (seq: number) =>
  item(seq, { kind: 'joined', personId: 'bob' });

test('what was in the feed when the space synced is history, never told', () => {
  const watch = createActivityWatch();
  expect(
    watch({ items: [bobJoined(1)], synced: true, me: 'alice' })
  ).toBeNull();
  expect(
    watch({ items: [bobJoined(1)], synced: true, me: 'alice' })
  ).toBeNull();
});

test('nothing is told, and nothing is history, until the space has synced', () => {
  const watch = createActivityWatch();
  expect(
    watch({ items: [bobJoined(1)], synced: false, me: 'alice' })
  ).toBeNull();
  expect(
    watch({ items: [bobJoined(1)], synced: true, me: 'alice' })
  ).toBeNull();
  const carol = item(2, { kind: 'joined', personId: 'carol' });
  expect(
    watch({ items: [bobJoined(1), carol], synced: true, me: 'alice' })
  ).toBe(carol);
});

test('an important thing after syncing is told once', () => {
  const watch = createActivityWatch();
  watch({ items: [], synced: true, me: 'alice' });
  const joined = bobJoined(1);
  expect(watch({ items: [joined], synced: true, me: 'alice' })).toBe(joined);
  expect(watch({ items: [joined], synced: true, me: 'alice' })).toBeNull();
});

test('moves and a name change are in the feed but are not told', () => {
  const watch = createActivityWatch();
  watch({ items: [], synced: true, me: 'alice' });
  expect(
    watch({
      items: [
        item(1, { kind: 'game-move', personId: 'bob', move: 'e4', moves: 1 }),
        item(2, { kind: 'renamed', title: 'Friday' }, 'bob'),
        item(3, { kind: 'away', personId: 'bob' }),
      ],
      synced: true,
      me: 'alice',
    })
  ).toBeNull();
});

test('several at once are told by the newest important one', () => {
  const items = [
    item(1, { kind: 'game-started' }),
    item(2, { kind: 'game-move', personId: 'bob', move: 'e4', moves: 1 }),
    item(3, { kind: 'left', personId: 'carol' }),
    item(4, { kind: 'away', personId: 'dan' }),
  ];
  expect(newestToTell(items, 0, 'alice')).toBe(items[2] ?? null);
  expect(newestToTell(items, 3, 'alice')).toBeNull();
});

test('what the viewer did themself is not told to them', () => {
  const me = 'alice';
  expect(
    spaceFeedItemIsMine(item(1, { kind: 'joined', personId: me }), me)
  ).toBe(true);
  expect(
    spaceFeedItemIsMine(
      item(1, { kind: 'removed', personId: 'bob', byId: me }, me),
      me
    )
  ).toBe(true);
  expect(spaceFeedItemIsMine(item(1, { kind: 'game-started' }, me), me)).toBe(
    true
  );
  expect(
    spaceFeedItemIsMine(item(1, { kind: 'joined', personId: 'bob' }), me)
  ).toBe(false);
  expect(spaceFeedItemIsMine(item(1, { kind: 'ended' }), '')).toBe(false);
  expect(
    newestToTell([item(1, { kind: 'joined', personId: me })], 0, me)
  ).toBeNull();
});
