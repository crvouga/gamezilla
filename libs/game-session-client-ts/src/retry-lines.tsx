import { t } from '@lingui/core/macro';
import {
  isRegretted,
  type MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { PracticeLine } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameHistoryRecord } from './use-game-records';

export function retryLines(
  record: GameHistoryRecord,
  verdicts: readonly MoveVerdict[],
  side: string,
  ply: number
): PracticeLine[] {
  const lines = verdicts.filter(
    (v) => v.side === side && isRegretted(v.grade) && v.better !== null
  );
  return lines
    .sort((a, b) => Math.abs(a.ply - ply) - Math.abs(b.ply - ply))
    .flatMap((v) => {
      const move = record.moves[v.ply - 1];
      if (!move || !v.better) return [];
      const number = Math.ceil(v.ply / 2);
      return [
        {
          position: move.before,
          actions: [v.better.action],
          title: t`Retry move ${number}`,
          explanation: v.better.reason,
        },
      ];
    });
}
