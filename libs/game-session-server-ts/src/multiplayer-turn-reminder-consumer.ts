import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import {
  clockLeftMs,
  clockLowOnTime,
  sideToMove,
} from '@libs/game-matchmaking-shared-ts/multiplayer-clock';
import {
  MultiplayerTurnReminderDue,
  multiplayerNotices,
} from '@libs/game-matchmaking-shared-ts/multiplayer-notices';
import { Notifications } from '@libs/notifications-server-ts/notifications-service';
import { ProfileReadRepository } from '@libs/profile-shared-ts/read-profile';
import { defineOutboxConsumer } from '@pkgs/outbox-shared-ts/define-consumer';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { timeLeftText } from './multiplayer-notice-text';
import { noticeOpponent, sendTurnNotice } from './multiplayer-turn-notice';

export function createMultiplayerTurnReminderConsumer(rules: TurnGames) {
  return defineOutboxConsumer({
    id: 'chess.multiplayer-turn-reminder',
    on: MultiplayerTurnReminderDue,
    async handler({ tx, clock, createId }, payload) {
      const game = await new MultiplayerGameRepository(tx).byId(payload.gameId);
      if (game === null || game.revision !== payload.revision) return;
      const side = sideToMove(game);
      const nowMs = clock.now();
      if (!clockLowOnTime(game, side, nowMs)) return;
      const person = multiplayerNotices(game).find((p) => p.turn);
      if (person === undefined) return;
      const profiles = new ProfileReadRepository(tx);
      if ((await profiles.readCardById(person.userId)) === null) return;
      await sendTurnNotice(
        {
          tx,
          notifications: new Notifications({ tx, clock, createId }),
          game,
          gameType: rules.forPosition(game.fen).id,
          person,
          opponent: await noticeOpponent(profiles, person),
        },
        timeLeftText(clockLeftMs(game, side, nowMs))
      );
      return { notifyUserIds: [person.userId] };
    },
  });
}
