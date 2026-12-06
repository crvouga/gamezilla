import { expect, test } from 'bun:test';
import {
  puzzleContentTopic,
  puzzlePlatformContentTopic,
} from '@libs/game-puzzle-shared-ts/content-topic-map';
import { puzzleCatalogueTopic } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import { GAME_PUZZLE_SERVER } from '@libs/game-puzzle-shared-ts/puzzle-sub-server';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';

test('every device is granted the puzzle catalogue topic its queries subscribe to', async () => {
  const topics = await GAME_PUZZLE_SERVER.pubsubTopics?.({
    actorId: 'anyone',
    deviceId: 'anyone',
    accountId: null,
    db: SqlClientImplMockingbirdSqlite.open(),
    nowMs: 0,
  });
  expect(topics).toEqual([
    puzzleCatalogueTopic(),
    puzzleContentTopic,
    puzzlePlatformContentTopic,
  ]);
  expect(topics).toEqual([
    'system:chess_puzzles',
    'system:game-puzzle-content',
    'system:game-puzzle-platform-content',
  ]);
});
