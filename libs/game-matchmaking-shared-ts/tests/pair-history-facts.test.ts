import { expect, test } from 'bun:test';
import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { seedMultiplayerGame } from './seed-multiplayer-game';

test('one history read preserves unfinished counts and completed colour balances', async () => {
  const db = await openConformanceDb(MULTIPLAYER_TABLES);
  try {
    const rows = [
      { white_id: 'alice', black_id: 'bob', outcome: 'white' },
      { white_id: 'bob', black_id: 'alice', outcome: 'draw' },
      { white_id: 'alice', black_id: 'carol', outcome: 'aborted' },
      { white_id: 'bob', black_id: 'dave', outcome: 'ongoing' },
      { white_id: 'carol', black_id: 'dave', outcome: 'black' },
      { white_id: 'alice', black_id: 'dave', outcome: 'ongoing' },
    ] as const;
    for (const [index, row] of rows.entries())
      await seedMultiplayerGame(db, { id: `game-${index}`, ...row });
    let reads = 0;
    const tx: SqlTx = {
      query: (query) => {
        reads++;
        return db.query(query);
      },
      run: async () => {
        throw new Error('history reads must not write');
      },
    };
    const facts = await new MultiplayerGameRepository(tx).matchmakingFacts([
      'alice',
      'bob',
      'carol',
    ]);
    expect([...facts]).toEqual([
      ['alice', { unfinished: 1, colourBalance: 0 }],
      ['bob', { unfinished: 1, colourBalance: 0 }],
      ['carol', { unfinished: 0, colourBalance: 1 }],
    ]);
    expect(reads).toBe(1);
  } finally {
    await db.disconnect();
  }
});
