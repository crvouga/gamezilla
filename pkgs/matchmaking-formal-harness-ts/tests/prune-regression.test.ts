import { describe, expect, test } from 'bun:test';
import {
  ENGINES,
  joinInput,
  openLobby,
} from '@pkgs/matchmaking-formal-harness-ts/lobby';
import { waitingRows } from '@pkgs/matchmaking-formal-harness-ts/lobby-rows';
import {
  type RecordedStatement,
  recording,
} from '@pkgs/matchmaking-formal-harness-ts/recording-client';
import sql from '@pkgs/sql-root-shared-ts/sql';

const PRUNE = /UPDATE\s+matchmaking_active_partitions\s+AS\s+ap/i;

// regression: prune-unlists-waiting-partition
describe('the tick prune cannot unlist a partition a concurrent begin just filled', () => {
  for (const backend of ENGINES) {
    test(`${backend}: the prune reads and writes in one serializable transaction`, async () => {
      const log: RecordedStatement[] = [];
      const lobby = await openLobby(backend, {
        replicas: 1,
        wrap: recording(log),
      });
      try {
        const [replica] = lobby.replicas;
        if (replica === undefined) throw new Error('no replica');
        const joined = await replica.join(joinInput('alice', 'r1'));
        const id = joined.participantId;
        if (id === null) throw new Error('alice did not start');
        await replica.leave({
          ownerId: 'alice',
          participantId: id,
          requestId: 'r2',
        });
        log.length = 0;
        await replica.tick();
        const prunes = log.filter((entry) => PRUNE.test(entry.sql));
        expect(prunes.length).toBe(1);
        expect(prunes.every((entry) => entry.inTransaction)).toBe(true);
        await replica.join(joinInput('bob', 'r3'));
        const listed = await lobby.store.query(sql<{ n: number }>`
          SELECT COUNT(*) AS n FROM matchmaking_active_partitions WHERE deleted_at IS NULL`);
        expect(Number(listed[0]?.n)).toBe(1);
        expect((await waitingRows(lobby.store)).length).toBe(2);
      } finally {
        await lobby.close();
      }
    }, 60_000);
  }
});
