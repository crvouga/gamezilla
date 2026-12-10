import { expect, test } from 'bun:test';
import {
  CONTENT_TRAILS,
  ContentTrailShown,
  contentTrailOf,
  ShowContentTrail,
} from '@libs/game-puzzle-shared-ts/content-trail-selection';
import type { GameCommandContext } from '@libs/spaces-shared-ts/game';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

const module = CONTENT_TRAILS.bind(createTurnGames([]));
const commands = module.commandRouters[0];
const events = module.eventRouters[0];

const PACK = JSON.stringify({
  section: 'play',
  trail: [
    {
      kind: 'edition',
      revisionId: 'bundled:pack-game:dispatch',
      packRevisionId: null,
    },
  ],
});

function unhandled(): never {
  throw new Error('unhandled message');
}

function show(
  state: RoomState,
  identity: string,
  command: Message
): { readonly state: RoomState; readonly events: readonly Message[] } {
  const ctx: GameCommandContext = {
    identity,
    ts: 0,
    commandId: 'cmd',
    random: () => 0,
    authority: true,
  };
  const result = commands?.router.dispatch(state, ctx, command, unhandled);
  if (result === undefined || !result.ok) throw new Error('refused');
  let next = state;
  for (const event of result.events)
    next = events?.router.dispatch(next, undefined, event, unhandled) ?? next;
  return { state: next, events: result.events };
}

// regression: space-puzzle-trail-differs-across-devices
test("one person's devices in a space show the same open pack", () => {
  const opened = show(
    {},
    'alice',
    ShowContentTrail({ game: 'pack-game', trail: PACK })
  );
  expect(contentTrailOf(opened.state, 'alice', 'pack-game')).toBe(PACK);
  expect(contentTrailOf(opened.state, 'bob', 'pack-game')).toBeUndefined();
  expect(contentTrailOf(opened.state, 'alice', 'other-game')).toBeUndefined();

  const closed = show(
    opened.state,
    'alice',
    ShowContentTrail({ game: 'pack-game', trail: null })
  );
  expect(contentTrailOf(closed.state, 'alice', 'pack-game')).toBeNull();
});

test('showing the trail already open changes nothing', () => {
  const opened = show(
    {},
    'alice',
    ShowContentTrail({ game: 'pack-game', trail: PACK })
  );
  const again = show(
    opened.state,
    'alice',
    ShowContentTrail({ game: 'pack-game', trail: PACK })
  );
  expect(again.events).toEqual([]);
});

test('trail messages refuse malformed games and oversized trails', () => {
  expect(
    ShowContentTrail.is(ShowContentTrail({ game: 'pack-game', trail: null }))
  ).toBe(true);
  expect(() => ShowContentTrail({ game: 'Not A Game', trail: null })).toThrow();
  expect(() =>
    ShowContentTrail({ game: 'pack-game', trail: 'x'.repeat(4097) })
  ).toThrow();
  expect(() =>
    ContentTrailShown({ identity: '', game: 'pack-game', trail: null })
  ).toThrow();
});
