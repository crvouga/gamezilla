import {
  type ConnectFour,
  dropDisc,
  legalColumns,
  replayConnectFour,
  winningDrops,
} from './connect-four';

export type Horizon = 1 | 2 | 3;

function canFinish(game: ConnectFour, moves: 1 | 2): boolean {
  if (winningDrops(game).length > 0) return true;
  if (moves === 1) return false;
  return legalColumns(game).some((column) => {
    const attack = dropDisc(game, column);
    if (!attack || attack.result !== 0) return false;
    return legalColumns(attack).every((reply) => {
      const next = dropDisc(attack, reply);
      return next !== null && winningDrops(next).length > 0;
    });
  });
}

export function forceWin(
  game: ConnectFour,
  column: number,
  moves: Horizon
): ConnectFour | null {
  const attack = dropDisc(game, column);
  if (!attack || attack.result === game.turn) return attack;
  if (attack.result !== 0 || moves === 1) return null;
  return defend(attack, moves === 2 ? 1 : 2);
}

function defend(attack: ConnectFour, moves: 1 | 2): ConnectFour | null {
  const threats = winningDrops(attack, attack.turn === 1 ? 2 : 1);
  const replies = legalColumns(attack).toSorted(
    (a, b) =>
      Number(threats.includes(b)) - Number(threats.includes(a)) ||
      Math.abs(a - 3) - Math.abs(b - 3)
  );
  let defense: ConnectFour | null = null;
  for (const reply of replies) {
    const next = dropDisc(attack, reply);
    if (!next || next.result !== 0 || !canFinish(next, moves)) return null;
    if (
      !defense ||
      (winningDrops(defense).length > 0 && winningDrops(next).length === 0)
    )
      defense = next;
  }
  return defense;
}

export function practiceStart(game: ConnectFour): ConnectFour {
  if (!game.result) return game;
  for (let index = game.moves.length - 2; index >= 0; index--) {
    const before = replayConnectFour(game.moves.slice(0, index));
    const played = game.moves[index];
    if (played === undefined) continue;
    const after = dropDisc(before, played);
    if (!after) continue;
    if (winningDrops(before).length > 0) return before;
    if (
      winningDrops(after).length &&
      legalColumns(before).some((column) => {
        const alternative = dropDisc(before, column);
        return alternative && winningDrops(alternative).length === 0;
      })
    )
      return before;
  }
  return replayConnectFour(game.moves.slice(0, -2));
}
