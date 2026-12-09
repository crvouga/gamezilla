import { dismissMultiplayerResultNotice } from '@libs/game-matchmaking-shared-ts/dismiss-result-notice-mutation';
import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import {
  DISMISS_RESULT_NOTICE_ACTION,
  MULTIPLAYER_NOTICE_NAMESPACE,
  MULTIPLAYER_RESULT_NOTICE,
  type MultiplayerNoticePerson,
  MultiplayerNoticesDue,
  multiplayerNotices,
  multiplayerResultNoticeSource,
  multiplayerTurnNoticeSource,
} from '@libs/game-matchmaking-shared-ts/multiplayer-notices';
import { registerNotificationActionHandler } from '@libs/notifications-server-ts/action-registry';
import { Notifications } from '@libs/notifications-server-ts/notifications-service';
import { NotificationsError } from '@libs/notifications-shared-ts/notifications-errors';
import type { ProfileCard } from '@libs/profile-shared-ts/profile-card';
import { ProfileReadRepository } from '@libs/profile-shared-ts/read-profile';
import { defineOutboxConsumer } from '@pkgs/outbox-shared-ts/define-consumer';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  flaggedSide,
  resultNoticeTitle,
  resultReasonText,
} from './multiplayer-notice-text';
import type {
  NoticeOpponent,
  NoticeReconcile,
} from './multiplayer-turn-notice';
import {
  noticePresentation,
  opponentLabel,
  sendTurnNotice,
} from './multiplayer-turn-notice';

async function reconcileTurnNotice(r: NoticeReconcile): Promise<void> {
  if (r.person.turn) {
    await sendTurnNotice(r, null);
    return;
  }
  await r.notifications.deactivate({
    userId: r.person.userId,
    source: multiplayerTurnNoticeSource(r.game.id),
  });
}

async function reconcileResultNotice(r: NoticeReconcile): Promise<void> {
  if (r.person.result === null) return;
  await r.notifications.send({
    userId: r.person.userId,
    source: multiplayerResultNoticeSource(r.game.id),
    category: 'informational',
    presentation: noticePresentation(
      r.opponent,
      {
        title: resultNoticeTitle(r.person.result, opponentLabel(r.opponent)),
        body:
          r.person.result === 'aborted'
            ? undefined
            : resultReasonText(r.game, r.text),
      },
      r.gameType
    ),
    actions: [
      { id: DISMISS_RESULT_NOTICE_ACTION, label: 'Dismiss', variant: 'ghost' },
    ],
    payload: {
      gameId: r.game.id,
      result: r.person.result,
      reason: r.game.reason,
      flaggedSide: flaggedSide(r.game),
      opponentUserId: r.opponent.userId,
      opponentUsername: r.opponent.username,
    },
    groupKey: 'chess:multiplayer-results',
    priority: 5,
  });
}

async function readNoticeProfiles(
  profiles: ProfileReadRepository,
  people: readonly MultiplayerNoticePerson[]
): Promise<ReadonlyMap<string, ProfileCard | null>> {
  const ids = [
    ...new Set(
      people.flatMap((person) =>
        person.opponentId.length > 0
          ? [person.userId, person.opponentId]
          : [person.userId]
      )
    ),
  ];
  const loaded = await Promise.all(
    ids.map(
      async (userId) => [userId, await profiles.readCardById(userId)] as const
    )
  );
  return new Map(loaded);
}

function opponentFromCards(
  cards: ReadonlyMap<string, ProfileCard | null>,
  opponentId: string
): NoticeOpponent {
  const card = opponentId.length === 0 ? null : (cards.get(opponentId) ?? null);
  return {
    userId: opponentId,
    username: card?.username ?? '',
    avatarConfig: card?.avatarConfig ?? null,
  };
}

export function createMultiplayerNoticesConsumer(rules: TurnGames) {
  return defineOutboxConsumer({
    id: 'chess.multiplayer-notices',
    on: MultiplayerNoticesDue,
    async handler({ tx, clock, createId }, payload) {
      const game = await new MultiplayerGameRepository(tx).byId(payload.gameId);
      if (game === null) return;
      const people = multiplayerNotices(game);
      if (people.length === 0) return;
      const notifications = new Notifications({ tx, clock, createId });
      const cards = await readNoticeProfiles(
        new ProfileReadRepository(tx),
        people
      );
      const gameType = rules.forPosition(game.fen).id;
      const text = rules.capability(gameType, 'matchmaking')?.notice;
      const notified: string[] = [];
      for (const person of people) {
        if ((cards.get(person.userId) ?? null) === null) continue;
        const reconcile = {
          tx,
          notifications,
          game,
          person,
          opponent: opponentFromCards(cards, person.opponentId),
          gameType,
          text,
        };
        await reconcileTurnNotice(reconcile);
        await reconcileResultNotice(reconcile);
        notified.push(person.userId);
      }
      return notified.length === 0 ? undefined : { notifyUserIds: notified };
    },
  });
}

export function registerMultiplayerNoticeActions(): void {
  registerNotificationActionHandler(
    MULTIPLAYER_NOTICE_NAMESPACE,
    async (ctx) => {
      const gameId = ctx.interaction.payload['gameId'];
      if (
        ctx.actionId !== DISMISS_RESULT_NOTICE_ACTION ||
        ctx.interaction.sourceType !== MULTIPLAYER_RESULT_NOTICE ||
        typeof gameId !== 'string'
      )
        throw new NotificationsError(
          'NOTIFICATIONS_UNKNOWN_ACTION',
          `Unknown multiplayer notice action: ${ctx.actionId}`
        );
      await ctx.db.transaction((tx) =>
        dismissMultiplayerResultNotice(
          tx,
          { gameId, userId: ctx.actorId },
          ctx.clock.now()
        )
      );
      return { notifyUserIds: [ctx.actorId], tables: ['notifications'] };
    }
  );
}
