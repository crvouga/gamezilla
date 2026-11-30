import {
  type MultiplayerRoster,
  multiplayerOwner,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import type { ProfileFinishedMatch } from '@libs/game-matchmaking-shared-ts/profile-finished-matches';

export type MatchStanding = {
  readonly person: string;
  readonly wins: number;
  readonly games: number;
  readonly rank: number;
};

/** Competition ranking across the viewer's finished matches. Ties share a place. */
export function matchLeaderboard(
  matches: readonly Pick<
    ProfileFinishedMatch,
    keyof MultiplayerRoster | 'outcome'
  >[]
): readonly MatchStanding[] {
  const scores = new Map<
    string,
    { person: string; wins: number; games: number }
  >();
  for (const match of matches) {
    for (const side of multiplayerSides(match)) {
      const person = multiplayerOwner(match, side);
      if (person.startsWith('deleted:')) continue;
      const score = scores.get(person) ?? { person, wins: 0, games: 0 };
      score.games++;
      if (side === match.outcome) score.wins++;
      scores.set(person, score);
    }
  }
  const sorted = [...scores.values()].sort(
    (a, b) => b.wins - a.wins || a.person.localeCompare(b.person, 'en')
  );
  let rank = 0;
  return sorted.map((score, index) => {
    if (score.wins !== sorted[index - 1]?.wins) rank = index + 1;
    return { ...score, rank };
  });
}

export type GameMatchLeaderboard = {
  readonly id: string;
  readonly name: string;
  readonly entries: readonly MatchStanding[];
};

/** Unknown legacy games still count in All games. Each named board counts its own matches. */
export function matchLeaderboards(
  matches: readonly ProfileFinishedMatch[],
  gameOf: (match: ProfileFinishedMatch) => {
    readonly id: string | undefined;
    readonly name: string;
  }
) {
  const groups = new Map<
    string,
    { name: string; matches: ProfileFinishedMatch[] }
  >();
  for (const match of matches) {
    const game = gameOf(match);
    if (game.id === undefined) continue;
    const group = groups.get(game.id) ?? { name: game.name, matches: [] };
    group.matches.push(match);
    groups.set(game.id, group);
  }
  const games: GameMatchLeaderboard[] = [];
  if (groups.size > 1) {
    for (const [id, group] of groups)
      games.push({
        id,
        name: group.name,
        entries: matchLeaderboard(group.matches),
      });
  }
  return { entries: matchLeaderboard(matches), games };
}
