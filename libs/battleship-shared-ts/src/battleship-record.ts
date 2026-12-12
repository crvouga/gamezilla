import type { GameRecordMetadata } from '@pkgs/turn-game-shared-ts/game-rules';
import { decodeBattleshipPosition, roundLabel } from './battleship-position';

export function battleshipRecord(
  position: string,
  _history: string,
  metadata: GameRecordMetadata
): string {
  const { actions, mode } = decodeBattleshipPosition(position);
  return JSON.stringify({
    game: 'battleship',
    ruleset: mode ? `${mode}-10x10-v2` : 'classic-10x10-v1',
    metadata,
    position,
    shots: actions.map(roundLabel),
  });
}
