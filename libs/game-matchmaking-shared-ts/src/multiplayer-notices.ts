import type { NotificationSource } from '@libs/notifications-shared-ts/notification-id';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { insertOutboxEvent } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { GAME_PLATFORM_NAMESPACE } from './durable-names';
import type { MultiplayerGame } from './game-state';
import { awaitingSetups } from './game-state';
import { lowOnTimeAtMs } from './multiplayer-clock';
import {
  multiplayerOwner,
  multiplayerPeople,
  multiplayerSides,
} from './multiplayer-roster';
import { isDailyTimeControl } from './time-control';

const messages = createMessageNamespace(GAME_PLATFORM_NAMESPACE, 'outbox');

export const MultiplayerNoticesDue = messages(
  'multiplayer-notices',
  (value: unknown): value is { readonly gameId: string } =>
    isPlainRecord(value) &&
    typeof value['gameId'] === 'string' &&
    value['gameId'].length > 0
);

export const MultiplayerTurnReminderDue = messages(
  'multiplayer-turn-reminder',
  (
    value: unknown
  ): value is { readonly gameId: string; readonly revision: number } =>
    isPlainRecord(value) &&
    typeof value['gameId'] === 'string' &&
    value['gameId'].length > 0 &&
    typeof value['revision'] === 'number' &&
    Number.isInteger(value['revision'])
);

export const MULTIPLAYER_NOTICE_NAMESPACE = GAME_PLATFORM_NAMESPACE;
export const MULTIPLAYER_TURN_NOTICE = 'multiplayer-turn';
export const MULTIPLAYER_RESULT_NOTICE = 'multiplayer-result';
export const DISMISS_RESULT_NOTICE_ACTION = 'dismiss';

export function multiplayerTurnNoticeSource(
  gameId: string
): NotificationSource {
  return {
    namespace: MULTIPLAYER_NOTICE_NAMESPACE,
    type: MULTIPLAYER_TURN_NOTICE,
    id: gameId,
  };
}

export function multiplayerResultNoticeSource(
  gameId: string
): NotificationSource {
  return {
    namespace: MULTIPLAYER_NOTICE_NAMESPACE,
    type: MULTIPLAYER_RESULT_NOTICE,
    id: gameId,
  };
}

export type MultiplayerNoticeResult = 'won' | 'lost' | 'drawn' | 'aborted';

export type MultiplayerNoticePerson = {
  readonly userId: string;
  readonly opponentId: string;
  readonly turn: boolean;
  readonly result: MultiplayerNoticeResult | null;
};

type NoticeFields = Pick<
  MultiplayerGame,
  | 'white_id'
  | 'black_id'
  | 'red_id'
  | 'blue_id'
  | 'turn'
  | 'outcome'
  | 'time_control'
  | 'setup_ready'
>;

function resultFor(
  game: NoticeFields,
  side: GameSide
): MultiplayerNoticeResult | null {
  if (game.outcome === 'ongoing') return null;
  if (game.outcome === 'aborted') return 'aborted';
  if (game.outcome === 'draw') return 'drawn';
  return game.outcome === side ? 'won' : 'lost';
}

export function multiplayerNotices(
  game: NoticeFields
): readonly MultiplayerNoticePerson[] {
  if (!isDailyTimeControl(game.time_control)) return [];
  const person = (
    side: GameSide,
    userId: string,
    opponentId: string
  ): MultiplayerNoticePerson => ({
    userId,
    opponentId,
    turn:
      game.outcome === 'ongoing' &&
      !awaitingSetups(game) &&
      game.turn === userId,
    result: resultFor(game, side),
  });
  return multiplayerSides(game).map((side) => {
    const owner = multiplayerOwner(game, side);
    return person(
      side,
      owner,
      multiplayerPeople(game).find((id) => id !== owner) ?? ''
    );
  });
}

async function scheduleTurnReminder(
  tx: SqlTx,
  game: MultiplayerGame,
  nowMs: number
): Promise<void> {
  const dueAt = lowOnTimeAtMs(game);
  if (dueAt === null) return;
  await insertOutboxEvent(tx, {
    id: `chess.multiplayer-turn-reminder:${JSON.stringify([game.id, game.revision])}`,
    message: MultiplayerTurnReminderDue({
      gameId: game.id,
      revision: game.revision,
    }),
    nowIso: new Date(nowMs).toISOString(),
    availableAt: new Date(dueAt),
  });
}

export async function scheduleMultiplayerNotices(
  tx: SqlTx,
  change: {
    readonly before: NoticeFields | null;
    readonly after: MultiplayerGame;
  },
  nowMs: number
): Promise<void> {
  const { before, after } = change;
  if (!isDailyTimeControl(after.time_control)) return;
  if (
    before !== null &&
    before.turn === after.turn &&
    before.outcome === after.outcome &&
    before.setup_ready === after.setup_ready
  )
    return;
  const state = [after.id, after.revision, after.outcome];
  await Promise.all([
    insertOutboxEvent(tx, {
      id: `chess.multiplayer-notices:${JSON.stringify(after.setup_ready === null ? state : [...state, after.setup_ready])}`,
      message: MultiplayerNoticesDue({ gameId: after.id }),
      nowIso: new Date(nowMs).toISOString(),
    }),
    scheduleTurnReminder(tx, after, nowMs),
  ]);
}
