import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameRecordMetadata } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  decodeBattleshipPosition,
  parseShotAction,
  shotLabel,
} from './battleship-position';

export function battleshipRecord(
  position: string,
  _history: string,
  metadata: GameRecordMetadata
): string {
  const { actions } = decodeBattleshipPosition(position);
  return JSON.stringify({
    game: 'battleship',
    ruleset: 'classic-10x10-v1',
    metadata,
    position,
    shots: actions.map((action) =>
      shotLabel(present(parseShotAction(action), 'parseShotAction(action)'))
    ),
  });
}
