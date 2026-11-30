import { expect, test } from 'bun:test';
import { createChessServer } from '@libs/chess-root-server-ts/sub-server';
import { puzzleCatalogueTopic } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

// regression: mqtt-ungranted-topic-reconnect-loop
test('every device is granted the puzzle catalog topic its queries subscribe to', async () => {
  const topics = await createChessServer().pubsubTopics?.({
    actorId: 'anyone',
    deviceId: 'anyone',
    accountId: null,
    db: {} as SqlClient,
    nowMs: 0,
  });
  expect(topics).toEqual([puzzleCatalogueTopic()]);
});
