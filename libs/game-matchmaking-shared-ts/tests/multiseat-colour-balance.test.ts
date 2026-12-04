import { expect, test } from 'bun:test';
import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { seedMultiplayerGame } from './seed-multiplayer-game';

// regression: multiseat-colour-balance
test('playing an extra seat does not count as playing the second seat', async () => {
  const db = await openConformanceDb(MULTIPLAYER_TABLES);
  try {
    await seedMultiplayerGame(db, {
      id: 'first',
      white_id: 'alice',
      black_id: 'bob',
      red_id: 'carol',
      blue_id: 'dave',
      outcome: 'draw',
    });
    await seedMultiplayerGame(db, {
      id: 'second',
      white_id: 'bob',
      black_id: 'alice',
      red_id: 'dave',
      blue_id: 'carol',
      outcome: 'draw',
    });
    const people = await new MultiplayerGameRepository(db).matchmakingFacts([
      'carol',
    ]);
    expect(people.get('carol')?.colourBalance).toBe(0);
  } finally {
    await db.disconnect();
  }
});
