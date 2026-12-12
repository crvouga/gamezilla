import { isCell, offsetCell, orthogonalNeighbours } from './battleship-board';

export type BattleMode = 'classic' | 'streak' | 'arcade' | 'combo';
export const POWERS = ['row', 'column', 'pulse'] as const;
export type Power = (typeof POWERS)[number];
export type Round = 'single' | Power;
export function isPower(value: string): value is Power {
  return value === 'row' || value === 'column' || value === 'pulse';
}
export function hasPowers(mode: BattleMode = 'classic'): boolean {
  return mode === 'arcade' || mode === 'combo';
}
export function keepsTurn(mode: BattleMode = 'classic'): boolean {
  return mode === 'streak' || mode === 'combo';
}
export function changeMode(
  mode: BattleMode,
  choice: string
): BattleMode | null {
  switch (choice) {
    case 'alternate':
      return hasPowers(mode) ? 'arcade' : 'classic';
    case 'streak':
      return hasPowers(mode) ? 'combo' : 'streak';
    case 'powers-off':
      return keepsTurn(mode) ? 'streak' : 'classic';
    case 'powers-on':
      return keepsTurn(mode) ? 'combo' : 'arcade';
    default:
      return null;
  }
}
export function actionMode(action: string): BattleMode {
  const tag = action.split('/', 1)[0];
  return tag === 'streak' || tag === 'combo' || tag === 'arcade'
    ? tag
    : 'classic';
}
export function roundProposal(round: Round, cell: string): string {
  return round === 'single' ? cell : `${round}/${cell}`;
}
export function parseProposal(
  proposal: string
): { round: Round; cell: string } | null {
  if (isCell(proposal)) return { round: 'single', cell: proposal };
  const [round, cell, ...extra] = proposal.split('/');
  return round && isPower(round) && cell && isCell(cell) && !extra.length
    ? { round, cell }
    : null;
}
export function roundCells(
  round: Round,
  cell: string,
  targeted: ReadonlySet<string>
): readonly string[] {
  if (!isCell(cell) || targeted.has(cell)) return [];
  if (round === 'single') return [cell];
  const axis = round === 'row' ? { dc: 1, dr: 0 } : { dc: 0, dr: 1 };
  const nearby =
    round === 'pulse'
      ? orthogonalNeighbours(cell)
      : [offsetCell(cell, axis, -1), offsetCell(cell, axis)];
  return [
    cell,
    ...nearby.filter((at): at is string => at !== null && !targeted.has(at)),
  ];
}
