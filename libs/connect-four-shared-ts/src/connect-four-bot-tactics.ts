import type { ConnectFour } from './connect-four';
import { dropDisc, legalColumns, winningDrops } from './connect-four';

export function connectFourTacticalColumns(
  game: ConnectFour
): readonly number[] {
  const legal = legalColumns(game);
  const winning = winningDrops(game);
  if (winning.length > 0) return winning;
  const safe = legal.filter((column) => {
    const next = dropDisc(game, column);
    return next !== null && winningDrops(next).length === 0;
  });
  return safe.length > 0 ? safe : legal;
}
