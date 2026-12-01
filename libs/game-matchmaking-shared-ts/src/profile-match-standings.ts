import { rankEntries } from '@pkgs/sync-engine-results-shared-ts/result-ranking';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { offeredMatchChoices } from './match-choice';
import type { MultiplayerRoster } from './multiplayer-roster';
import { multiplayerOwner, multiplayerSides } from './multiplayer-roster';
import type { MatchActivityEntry, MatchBoard } from './profile-match-queries';
import {
  PROFILE_BOARD_GAMES_LIMIT,
  PROFILE_BOARD_LIMIT,
} from './profile-match-queries';

export type FinishedMatch = MultiplayerRoster & {
  readonly outcome: string;
  readonly time_control: string | null;
  readonly fen: string;
};

function nullableText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function finishedMatchOf(
  row: Readonly<Record<string, unknown>>
): FinishedMatch {
  return {
    white_id: String(row['white_id'] ?? ''),
    black_id: String(row['black_id'] ?? ''),
    red_id: nullableText(row['red_id']),
    blue_id: nullableText(row['blue_id']),
    outcome: String(row['outcome'] ?? ''),
    time_control: nullableText(row['time_control']),
    fen: String(row['fen'] ?? ''),
  };
}

export function matchGameIdOf(
  rules: TurnGames
): (match: Pick<FinishedMatch, 'time_control' | 'fen'>) => string | null {
  const byChoice = new Map(
    offeredMatchChoices(rules).map(({ id }) => [id, rules.forControl(id).id])
  );
  return (match) =>
    byChoice.get(match.time_control ?? '') ??
    rules.games.find((game) => game.rules.recognizes(match.fen))?.rules.id ??
    null;
}

export function matchResultFor(
  match: Pick<FinishedMatch, 'outcome' | keyof MultiplayerRoster>,
  viewer: string
): MatchActivityEntry['result'] {
  if (match.outcome === 'draw') return 'draw';
  const side = multiplayerSides(match).find((each) => each === match.outcome);
  return side !== undefined && multiplayerOwner(match, side) === viewer
    ? 'won'
    : 'lost';
}

export function boardOf(
  matches: readonly Pick<FinishedMatch, 'outcome' | keyof MultiplayerRoster>[]
): MatchBoard {
  const scores = new Map<string, { wins: number; games: number }>();
  for (const match of matches) {
    for (const side of multiplayerSides(match)) {
      const person = multiplayerOwner(match, side);
      if (person.startsWith('deleted:')) continue;
      const score = scores.get(person) ?? { wins: 0, games: 0 };
      score.games += 1;
      if (side === match.outcome) score.wins += 1;
      scores.set(person, score);
    }
  }
  const ranked = rankEntries(
    [...scores].map(([person, score]) => ({
      id: person,
      score: score.wins,
      games: score.games,
    }))
  );
  return {
    entries: ranked.slice(0, PROFILE_BOARD_LIMIT).map((entry) => ({
      person: entry.id,
      wins: entry.score,
      games: entry.games,
      rank: entry.rank,
    })),
    total: ranked.length,
  };
}

export function gameBoardsOf(
  matches: readonly FinishedMatch[],
  gameOf: (match: FinishedMatch) => string | null
): readonly (MatchBoard & { readonly id: string })[] {
  const groups = new Map<string, FinishedMatch[]>();
  for (const match of matches) {
    const id = gameOf(match);
    if (id === null) continue;
    groups.set(id, [...(groups.get(id) ?? []), match]);
  }
  if (groups.size < 2) return [];
  return [...groups]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, PROFILE_BOARD_GAMES_LIMIT)
    .map(([id, group]) => ({ id, ...boardOf(group) }));
}
