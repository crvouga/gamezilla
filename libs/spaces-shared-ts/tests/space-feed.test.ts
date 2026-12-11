import { expect, test } from 'bun:test';
import { GameSelected } from '@libs/spaces-shared-ts/games';
import {
  createSpaceFeed,
  type SpaceFeedProjector,
  spaceFeedAboutPeople,
  spaceFeedImportant,
  spaceFeedPeople,
} from '@libs/spaces-shared-ts/space-feed';
import {
  MemberJoined,
  MemberLeft,
  SpaceEnded,
  SpaceRenamed,
} from '@libs/spaces-shared-ts/space-log-messages';
import {
  SpaceAwayChanged,
  SpaceSeatJoined,
  SpaceSeatLeft,
} from '@libs/spaces-shared-ts/space-members-messages';
import {
  ApplySpaceMembership,
  spaceServiceCommandRouter,
} from '@libs/spaces-shared-ts/space-service-command';
import {
  acceptUnknownPayload,
  createMessageNamespace,
  type Message,
} from '@pkgs/message-shared-ts/message';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';

const DemoMove = createMessageNamespace('demo')('move', acceptUnknownPayload);

type Told = { readonly event: Message; readonly by: string };

function by(event: Message, actor: string): Told {
  return { event, by: actor };
}

function log(...events: readonly (Message | Told)[]): LogEntry[] {
  return events.map((each, index) => {
    const told = 'by' in each ? each : { event: each, by: undefined };
    return {
      seq: index + 1,
      event: told.event,
      ts: 1_000 + index,
      ...(told.by === undefined
        ? {}
        : { actor: { id: told.by, clientId: 'c' } }),
    };
  });
}

const kinds = (items: ReturnType<ReturnType<typeof createSpaceFeed>>) =>
  items.map((item) => item.event.kind);

test('the feed tells who joined, who left and when the space ended, in order', () => {
  const feed = createSpaceFeed();
  const items = feed(
    log(
      SpaceSeatJoined({ memberId: 'alice' }),
      SpaceSeatJoined({ memberId: 'bob' }),
      SpaceSeatLeft({ memberId: 'bob' }),
      MemberLeft({ memberId: 'bob' }),
      SpaceEnded({})
    )
  );
  expect(items.map((item) => item.event)).toEqual([
    { kind: 'joined', personId: 'alice' },
    { kind: 'joined', personId: 'bob' },
    { kind: 'left', personId: 'bob' },
    { kind: 'ended' },
  ]);
  expect(items.map((item) => item.seq)).toEqual([1, 2, 4, 5]);
  expect(items[0]?.at).toBe(1_000);
});

test('a join the room records twice is one join', () => {
  const items = createSpaceFeed()(
    log(
      SpaceSeatJoined({ memberId: 'bob' }),
      by(MemberJoined({ memberId: 'bob' }), 'bob')
    )
  );
  expect(kinds(items)).toEqual(['joined']);
});

test('a person who left and joins again is told again', () => {
  const items = createSpaceFeed()(
    log(
      MemberJoined({ memberId: 'bob' }),
      MemberLeft({ memberId: 'bob' }),
      MemberJoined({ memberId: 'bob' })
    )
  );
  expect(kinds(items)).toEqual(['joined', 'left', 'joined']);
});

test('someone sent away by another person is a removal, not a departure', () => {
  const items = createSpaceFeed()(
    log(
      SpaceSeatJoined({ memberId: 'bob' }),
      MemberLeft({ memberId: 'bob', by: 'alice' }),
      MemberLeft({ memberId: 'carol', by: 'carol' })
    )
  );
  expect(items.map((item) => item.event)).toEqual([
    { kind: 'joined', personId: 'bob' },
    { kind: 'removed', personId: 'bob', byId: 'alice' },
    { kind: 'left', personId: 'carol' },
  ]);
});

test('a departed guest is not announced as back on the next presence update', () => {
  const items = createSpaceFeed()(
    log(
      SpaceAwayChanged({ away: { bob: 5, carol: 9 } }),
      SpaceSeatLeft({ memberId: 'bob' }),
      MemberLeft({ memberId: 'bob' }),
      SpaceAwayChanged({ away: {} })
    )
  );
  expect(
    items.filter((item) => item.event.kind === 'back').map((item) => item.event)
  ).toEqual([{ kind: 'back', personId: 'carol' }]);
  expect(spaceFeedImportant({ kind: 'back', personId: 'carol' })).toBe(true);
  expect(spaceFeedImportant({ kind: 'game-chosen', game: 'game-a' })).toBe(
    true
  );
});

test('stepping away and coming back follow the room’s away list', () => {
  const items = createSpaceFeed()(
    log(
      SpaceAwayChanged({ away: { bob: 5 } }),
      SpaceAwayChanged({ away: { bob: 5, carol: 9 } }),
      SpaceAwayChanged({ away: { carol: 9 } }),
      SpaceAwayChanged({ away: {} })
    )
  );
  expect(items.map((item) => item.event)).toEqual([
    { kind: 'away', personId: 'bob' },
    { kind: 'away', personId: 'carol' },
    { kind: 'back', personId: 'bob' },
    { kind: 'back', personId: 'carol' },
  ]);
});

test('a rename and the game the space follows are told with who did it', () => {
  const items = createSpaceFeed()(
    log(
      by(SpaceRenamed({ title: 'Friday night' }), 'alice'),
      by(GameSelected({ game: 'game-a' }), 'alice'),
      by(GameSelected({ game: null }), 'alice')
    )
  );
  expect(items.map((item) => [item.actorId, item.event])).toEqual([
    ['alice', { kind: 'renamed', title: 'Friday night' }],
    ['alice', { kind: 'game-chosen', game: 'game-a' }],
    ['alice', { kind: 'game-chosen', game: null }],
  ]);
});

test('reading a log that grew reads only what is new and keeps the old items', () => {
  const feed = createSpaceFeed();
  const entries = log(
    SpaceSeatJoined({ memberId: 'alice' }),
    SpaceSeatJoined({ memberId: 'bob' })
  );
  const first = feed(entries.slice(0, 1));
  expect(feed(entries.slice(0, 1))).toBe(first);
  const second = feed(entries);
  expect(kinds(second)).toEqual(['joined', 'joined']);
  expect(second[0]).toBe(first[0]);
});

test('a log that is no longer the one it was reading starts the feed over', () => {
  const feed = createSpaceFeed();
  feed(
    log(
      SpaceSeatJoined({ memberId: 'alice' }),
      SpaceSeatJoined({ memberId: 'bob' })
    )
  );
  const items = feed(log(SpaceSeatJoined({ memberId: 'zed' })));
  expect(items.map((item) => item.event)).toEqual([
    { kind: 'joined', personId: 'zed' },
  ]);
});

test('a game tells its story through a projector, remembering between entries', () => {
  const counting: SpaceFeedProjector = () => {
    let turns = 0;
    return ({ event }) => {
      if (event.type !== 'demo/move') return [];
      turns += 1;
      return [
        { kind: 'game-move', personId: null, move: `m${turns}`, moves: 1 },
      ];
    };
  };
  const items = createSpaceFeed([counting])(
    log(DemoMove({}), SpaceSeatJoined({ memberId: 'alice' }), DemoMove({}))
  );
  expect(items.map((item) => item.event)).toEqual([
    { kind: 'game-move', personId: null, move: 'm1', moves: 1 },
    { kind: 'joined', personId: 'alice' },
    { kind: 'game-move', personId: null, move: 'm2', moves: 1 },
  ]);
  expect(new Set(items.map((item) => item.id)).size).toBe(3);
});

test('only arrivals, departures, removals, endings and a game’s start and end call for attention', () => {
  expect(spaceFeedImportant({ kind: 'joined', personId: 'a' })).toBe(true);
  expect(spaceFeedImportant({ kind: 'left', personId: 'a' })).toBe(true);
  expect(
    spaceFeedImportant({ kind: 'removed', personId: 'a', byId: 'b' })
  ).toBe(true);
  expect(spaceFeedImportant({ kind: 'ended' })).toBe(true);
  expect(spaceFeedImportant({ kind: 'game-started' })).toBe(true);
  expect(spaceFeedImportant({ kind: 'away', personId: 'a' })).toBe(false);
  expect(spaceFeedImportant({ kind: 'renamed', title: 'x' })).toBe(false);
  expect(
    spaceFeedImportant({
      kind: 'game-move',
      personId: 'a',
      move: 'e4',
      moves: 1,
    })
  ).toBe(false);
  expect(spaceFeedAboutPeople({ kind: 'joined', personId: 'a' })).toBe(true);
  expect(spaceFeedAboutPeople({ kind: 'game-started' })).toBe(false);
});

test('the space service records who removed someone, so the feed can tell a removal from leaving', () => {
  const answer = spaceServiceCommandRouter.dispatch(
    {},
    {
      identity: ROOM_SERVICE_IDENTITY,
      ts: 1,
      commandId: 'c',
      random: () => 0.5,
      authority: true,
    },
    ApplySpaceMembership({ memberId: 'bob', change: 'left', by: 'alice' }),
    () => ({
      ok: false,
      error: { type: ROOM_ERROR_TYPE.invalidCommand, reason: 'unhandled' },
    })
  );
  expect(answer).toMatchObject({
    ok: true,
    events: [
      { payload: { memberId: 'bob' } },
      { payload: { memberId: 'bob', by: 'alice' } },
    ],
  });
  expect(
    ApplySpaceMembership.validatePayload({ memberId: 'b', change: 'left' })
  ).toBe(true);
  expect(
    ApplySpaceMembership.validatePayload({
      memberId: 'b',
      change: 'left',
      by: '',
    })
  ).toBe(false);
});

test('an item names everyone it is about, once for the client to look up', () => {
  const [item] = createSpaceFeed()(
    log(by(MemberLeft({ memberId: 'bob', by: 'alice' }), 'alice'))
  );
  expect(item).toBeDefined();
  if (item === undefined) return;
  expect(new Set(spaceFeedPeople(item))).toEqual(new Set(['alice', 'bob']));
});
