import { expect, test } from 'bun:test';
import { bothHaveMoved } from '@libs/game-matchmaking-shared-ts/game-state';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import { assertHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { refusals } from '../reference-game/faulty-game';
import {
  DOUBLE_TURN_BY_RULES_GAME,
  DOUBLE_TURN_GAME,
  DOUBLE_TURN_RULES,
} from './double-turn-game';
import { TAKES_TURNS_LAW } from './probe-verdict';

test('a game whose first side moves twice is refused by the turn law alone', () => {
  const refused = refusals(DOUBLE_TURN_GAME);
  expect([...refused.keys()]).toEqual([TAKES_TURNS_LAW]);
  expect(refused.get(TAKES_TURNS_LAW)).toContain(
    "after white's one at ply 1 it is white's turn, not black's"
  );
});

test('the same game, declaring that its rules decide the turn, keeps every law', () => {
  expect([...refusals(DOUBLE_TURN_BY_RULES_GAME).keys()]).toEqual([]);
});

test("a matched game's abort window counts two accepted moves as both people having moved", () => {
  const rules = DOUBLE_TURN_RULES;
  const first = rules.play(rules.initial(), 'one', '', []);
  const second = rules.play(first?.position ?? '', 'one', '', ['one']);
  expect([first?.turn, second?.turn]).toEqual(['white', 'black']);
  expect(bothHaveMoved({ revision: 2 })).toBe(true);
});

const SYSTEM = gameSystem('double-turn', [assertHarnessGame(DOUBLE_TURN_GAME)]);

test('the game-session engine itself seats each move by the turn the rules give', async () => {
  await using s = await openGameHarness(SYSTEM);
  await s.apply(establishGameSession, 'double-turn', { moves: ['one', 'one'] });
  const shown = (await s.read(readGameSessionScreen, 'bob'))?.current;
  expect(shown?.moves.map((move) => move.san)).toEqual([
    'one to 1',
    'one to 2',
  ]);
  expect(shown?.turn).toBe('black');
}, 120_000);
