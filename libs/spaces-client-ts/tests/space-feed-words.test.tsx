import { afterEach, expect, test } from 'bun:test';
import type { SpaceFeedEvent } from '@libs/spaces-shared-ts/space-feed';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup } from '@solidjs/testing-library';
import {
  type SpaceFeedLine,
  useSpaceFeedWordsFor,
} from '../src/use-space-feed-words';

afterEach(cleanup);

const NAMES: Readonly<Record<string, string>> = {
  alice: 'Alice',
  bob: 'Bob',
  me: 'You',
};

function words(event: SpaceFeedEvent, actorId: string | null = null) {
  let line: SpaceFeedLine | undefined;
  const Probe = () => {
    const describe = useSpaceFeedWordsFor(
      (id) => (id === null ? 'Someone' : (NAMES[id] ?? 'Someone')),
      (id) => (id === 'game-a' ? 'Game A' : id)
    );
    const told = () => {
      line = describe({ id: '1:0', seq: 1, at: null, actorId, event });
      return line.text;
    };
    return <p>{told()}</p>;
  };
  renderWithI18n(() => <Probe />);
  if (line === undefined) throw new Error('nothing was told');
  return line;
}

test('people coming and going read as one would say them', () => {
  expect(words({ kind: 'joined', personId: 'bob' }).text).toBe('Bob joined');
  expect(words({ kind: 'left', personId: 'bob' }).text).toBe('Bob left');
  expect(words({ kind: 'removed', personId: 'bob', byId: 'alice' }).text).toBe(
    'Alice removed Bob'
  );
  expect(words({ kind: 'away', personId: 'me' }).text).toBe('You stepped away');
  expect(words({ kind: 'back', personId: 'bob' }).text).toBe('Bob is back');
});

test('changes to the space say who made them', () => {
  expect(words({ kind: 'ended' }).text).toBe('The space stopped');
  expect(words({ kind: 'game-chosen', game: 'game-a' }, 'alice').text).toBe(
    'Alice chose Game A'
  );
  expect(words({ kind: 'game-chosen', game: null }, 'alice').text).toBe(
    'Alice cleared the game'
  );
});

test('a game being set up and played reads move by move', () => {
  expect(words({ kind: 'game-created', personId: 'bob', bot: true }).text).toBe(
    'Bob set up a game against a bot'
  );
  expect(
    words({ kind: 'game-ready', personId: 'bob', ready: false }).text
  ).toBe('Bob is not ready');
  expect(
    words({ kind: 'game-move', personId: 'alice', move: 'e4', moves: 1 }).text
  ).toBe('Alice played e4');
  expect(
    words({ kind: 'game-move', personId: null, move: 'e5', moves: 1 }).text
  ).toBe('A bot played e5');
});

test('how a game ends decides what is said and how important it looks', () => {
  const ended = (winnerIds: readonly string[], draw = false) =>
    words({ kind: 'game-ended', winnerIds, draw, reason: '' });
  expect(ended(['alice']).text).toBe('Alice won the game');
  expect(ended([], true).text).toBe('The game ended in a draw');
  expect(ended(['alice', 'bob']).text).toBe('The game ended');
  expect(words({ kind: 'game-cancelled' }).pill).toBe('game');
});
