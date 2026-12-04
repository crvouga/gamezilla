import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  GameRules,
  GameSide,
  GameWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import fc from 'fast-check';
import { mustBe } from './game-law-framework';
import type { HarnessGame } from './harness-game';
import { isTurnHarnessGame } from './harness-game';
import { playedRulesOf } from './played-rules';

export const WALK_PLIES = 40;

type Step = {
  readonly position: string;
  readonly turn: GameSide;
  readonly label: string;
  readonly winner: GameWinner | null;
  readonly reason: string | null;
};

export type PlayedMove = NonNullable<ReturnType<GameRules['play']>>;

export const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function walk(rules: GameRules, picks: readonly number[]) {
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  const steps: Step[] = [];
  for (const pick of picks) {
    const legal = rules.legal(position);
    if (legal.length === 0) break;
    const action = present(legal[pick % legal.length], 'a legal action');
    const played = mustBe(
      rules.play(position, action, history, actions),
      `the legal action ${action} was refused at ${position}`
    );
    actions.push(action);
    position = played.position;
    history = played.history;
    steps.push({
      position,
      turn: played.turn,
      label: played.label,
      winner: played.winner,
      reason: played.reason,
    });
    if (played.winner !== null) break;
  }
  return { actions, steps, position, history };
}

export const picks = fc.array(fc.nat(), { maxLength: WALK_PLIES });
export const draw = fc.double({
  min: 0,
  max: 1,
  maxExcluded: true,
  noNaN: true,
});
export const strangers = fc.oneof(
  fc.string({ maxLength: 6 }),
  fc.stringMatching(/^[a-h][1-8][a-h][1-8][a-z]?$/),
  fc.stringMatching(/^-?[0-9]{1,2}$/)
);

export function knownGamePositions(game: HarnessGame): readonly string[] {
  const positions = [game.shared.registration.rules.initial()];
  if (isTurnHarnessGame(game)) {
    const rules = playedRulesOf(game);
    const line = game.fixtures.firstSideVictory;
    positions.push(
      ...Array.from({ length: line.length + 1 }, (_, ply) =>
        rules.replay(line, ply)
      )
    );
  }
  for (const example of game.simulationFixtures?.examples ?? [])
    positions.push(example.initialPosition, example.expectedPosition);
  return positions;
}

export function misspellings(legal: readonly string[]): readonly string[] {
  return legal
    .slice(0, 6)
    .flatMap((action) => [
      ...['a', 'q', '!', '0', ' '].map((suffix) => `${action}${suffix}`),
      action.slice(0, -1),
      ` ${action}`,
      action.toUpperCase(),
    ])
    .filter((candidate) => !legal.includes(candidate));
}

export function walkLine(
  rules: GameRules,
  line: readonly string[]
): GameWinner | null {
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  let winner: GameWinner | null = null;
  for (const action of line) {
    const played = rules.play(position, action, history, actions);
    if (played === null) return null;
    actions.push(action);
    position = played.position;
    history = played.history;
    winner = played.winner;
  }
  return winner;
}

export function cycling(draws: readonly number[]): () => number {
  let next = 0;
  return () => present(draws[next++ % draws.length], 'a drawn number');
}
export const draws = fc.array(draw, { minLength: 1, maxLength: 12 });
