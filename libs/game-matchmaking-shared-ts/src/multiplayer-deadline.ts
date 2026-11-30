import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { insertOutboxEvent } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { GAME_PLATFORM_NAMESPACE } from './durable-names';
import type { MultiplayerGame } from './game-state';
import { multiplayerDeadlineMs } from './multiplayer-clock';

const messages = createMessageNamespace(GAME_PLATFORM_NAMESPACE, 'outbox');

export const MultiplayerDeadline = messages(
  'multiplayer-deadline',
  (value: unknown): value is { readonly gameId: string } =>
    isPlainRecord(value) &&
    typeof value['gameId'] === 'string' &&
    value['gameId'].length > 0
);

export const LIVE_MATCH_PROJECTION_MS = 5_000;

export async function scheduleMultiplayerDeadline(
  tx: SqlTx,
  game: MultiplayerGame,
  nowMs: number
): Promise<void> {
  const deadline =
    game.outcome === 'ongoing' && game.turn === ''
      ? (Math.floor(nowMs / LIVE_MATCH_PROJECTION_MS) + 1) *
        LIVE_MATCH_PROJECTION_MS
      : multiplayerDeadlineMs(game);
  if (deadline === null) return;
  await insertOutboxEvent(tx, {
    id: `chess.multiplayer-deadline:${JSON.stringify([game.id, deadline])}`,
    message: MultiplayerDeadline({ gameId: game.id }),
    nowIso: new Date(nowMs).toISOString(),
    availableAt: new Date(deadline),
  });
}
