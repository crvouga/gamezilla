import type { SpaceGamePlayers } from './space-types';

export type SpaceGameFit =
  | { kind: 'fits'; counts: readonly number[] }
  | { kind: 'bots'; target: number; bots: number }
  | { kind: 'needs'; target: number }
  | { kind: 'tooMany'; max: number }
  | { kind: 'solo' };

export function spaceGameFitDimmed(fit: SpaceGameFit): boolean {
  return fit.kind === 'needs';
}

export function spaceGameFit(
  players: SpaceGamePlayers,
  present: number
): SpaceGameFit {
  const counts = [...players.counts].sort((a, b) => a - b);
  const max = counts.at(-1) ?? 1;
  if (max === 1 && present > 1) return { kind: 'solo' };
  if (counts.includes(present)) return { kind: 'fits', counts };
  if (present > max) return { kind: 'tooMany', max };
  const target = counts.find((count) => count > present) ?? max;
  return { kind: 'needs', target };
}

export function spaceGameFitWithBots(
  players: SpaceGamePlayers,
  present: number
): SpaceGameFit {
  const fit = spaceGameFit(players, present);
  if (fit.kind !== 'needs' || !players.bots) return fit;
  return { kind: 'bots', target: fit.target, bots: fit.target - present };
}
