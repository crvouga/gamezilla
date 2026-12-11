import { describe, expect, test } from 'bun:test';
import {
  field,
  flag,
  items,
  maybeNatural,
  naturals,
} from '@libs/game-session-formal-harness-ts/formal-json';
import {
  buildLean,
  leanVectors,
} from '@libs/game-session-formal-harness-ts/lean';
import {
  GameSessionProgressed,
  GameSessionsChanged,
} from '@libs/game-session-shared-ts/game-session-commands';
import { compactGameSessionEvents } from '@libs/game-session-shared-ts/game-session-progress';
import { gameSessionEventReducer } from '@libs/game-session-shared-ts/game-session-router';
import {
  type GameSession,
  type GameSessions,
  GameSessionsAttr,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';

function moves(ids: readonly number[]): GameSession['moves'] {
  return ids.map((id) => ({ uci: `m${String(id)}`, san: `m${String(id)}` }));
}

function ids(list: GameSession['moves']): number[] {
  return list.map((move) => Number(move.uci.slice(1)));
}

function sessions(
  id: string,
  played: readonly number[],
  history: number
): GameSessions {
  return {
    current: {
      ...newGameSession({ id, creator: 'creator', position: 'start' }),
      moves: moves(played),
    },
    history: Array.from({ length: history }, (_, index) =>
      newGameSession({
        id: `past-${String(index)}`,
        creator: 'creator',
        position: 'start',
      })
    ),
  };
}

type LeanRow = {
  readonly before: readonly number[];
  readonly after: readonly number[];
  readonly sameId: boolean;
  readonly history: number;
  readonly progressed: {
    readonly base: number;
    readonly moves: readonly number[];
  } | null;
  readonly folded: readonly number[];
};

function rowOf(value: unknown): LeanRow {
  const progressed = field(value, 'progressed');
  return {
    before: naturals(field(value, 'before'), 'before'),
    after: naturals(field(value, 'after'), 'after'),
    sameId: flag(field(value, 'sameId'), 'sameId'),
    history: maybeNatural(field(value, 'history'), 'history') ?? 0,
    progressed:
      progressed === null
        ? null
        : {
            base: maybeNatural(field(progressed, 'base'), 'base') ?? 0,
            moves: naturals(field(progressed, 'moves'), 'moves'),
          },
    folded: naturals(field(value, 'folded'), 'folded'),
  };
}

function typescriptRow(row: LeanRow) {
  const previous = sessions('game-1', row.before, 0);
  const next = sessions(
    row.sameId ? 'game-1' : 'game-2',
    row.after,
    row.history
  );
  const state: RoomState = { ...GameSessionsAttr(previous) };
  const [event] = compactGameSessionEvents(state, [
    GameSessionsChanged({ games: next, commandId: 'command', reason: '' }),
  ]);
  if (event === undefined) throw new Error('compaction dropped the event');
  const progressed = GameSessionProgressed.is(event)
    ? { base: event.payload.base, moves: ids(event.payload.moves) }
    : null;
  const folded = gameSessionEventReducer.dispatch(
    state,
    undefined,
    event,
    (unchanged) => unchanged
  );
  return {
    progressed,
    folded: ids(GameSessionsAttr.from(folded).current?.moves ?? []),
  };
}

describe('Lean compaction model agrees with the TypeScript reducer', () => {
  test('every Lean vector compacts and folds the same way in TypeScript', () => {
    const build = buildLean();
    expect(build.ok, build.output).toBe(true);
    const rows = items(leanVectors(), 'vectors').map(rowOf);
    expect(rows.length).toBe(6400);
    expect(rows.some((row) => row.progressed !== null)).toBe(true);
    for (const row of rows) {
      const label = JSON.stringify(row);
      const actual = typescriptRow(row);
      expect(actual.progressed, label).toEqual(
        row.progressed === null
          ? null
          : { base: row.progressed.base, moves: [...row.progressed.moves] }
      );
      expect(actual.folded, label).toEqual([...row.folded]);
    }
  }, 300_000);
});
