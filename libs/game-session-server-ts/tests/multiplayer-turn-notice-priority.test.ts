import { expect, test } from 'bun:test';
import { sendTurnNotice } from '@libs/game-session-server-ts/multiplayer-turn-notice';
import { TIME_CRITICAL_PRIORITY } from '@libs/notifications-shared-ts/notifications-sections';
import type { PublishNotificationInput } from '@libs/notifications-shared-ts/publish-types';
import { present } from '@pkgs/assert-root-shared-ts/present';

async function published(
  remindLeft: string | null
): Promise<PublishNotificationInput> {
  const sent: PublishNotificationInput[] = [];
  await sendTurnNotice(
    {
      tx: {
        query: () => Promise.resolve([]),
        run: () => Promise.resolve({ changes: 0, lastInsertRowid: 0 }),
      },
      notifications: {
        send: (input) => {
          sent.push(input);
          return Promise.resolve();
        },
      },
      game: { id: 'game-1', revision: 3 },
      gameType: 'a-turn-game',
      person: { userId: 'sam', opponentId: 'avery', turn: true, result: null },
      opponent: { userId: 'avery', username: 'avery', avatarConfig: null },
    },
    remindLeft
  );
  expect(sent).toHaveLength(1);
  return present(sent[0], 'the published turn notice');
}

// regression: inbox-low-on-time-turn-ranks-late
test('a turn reminder outranks a plain turn notice', async () => {
  const reminder = await published('3 hours');
  const turn = await published(null);
  expect(reminder.priority).toBe(TIME_CRITICAL_PRIORITY);
  expect(turn.priority ?? 0).toBeLessThan(TIME_CRITICAL_PRIORITY);
  expect(turn.priority ?? 0).toBeGreaterThan(0);
});
