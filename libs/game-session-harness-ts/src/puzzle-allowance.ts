import { deviceMutationEnv } from '@libs/auth-shared-ts/device-mutation-env';
import { requireVirtualTime, sleepThroughTime } from '@libs/harness-ts/actions';
import { pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql } from '@libs/harness-ts/identity';
import { ACTION } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSIONS_TOPIC_MAP } from '@libs/permissions-shared-ts/topic-map';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import {
  topicMapCtxFromEnv,
  topicsFromWriteCapture,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import type { TurnHarnessGame } from './harness-game';
import { turnHarnessGameOf } from './harness-game-of';
import { openPuzzleLink, puzzleLinkTo } from './puzzle-link';
import { knownPuzzlesOf, theKnownPuzzle } from './puzzle-moves';
import { readPuzzleOnBoard, readPuzzleProbe } from './puzzle-probe';
import { openGamePuzzles } from './puzzle-screen';

const PUZZLE_START_QUOTA = ACTION.puzzleRatedSolve;

const DAY_MS = 86_400_000;
const WAIT_MS = 20_000;
const POLL_MS = 100;

export type PuzzleStartLedgerRow = {
  readonly id: string;
  readonly owner_id: string;
  readonly idempotency_key: string;
  readonly consumed_at: string;
};

function localSql(s: ProductHarness, actorId: string): SqlTx {
  const db = actorLocalSql(s, actorId);
  if (db === null) throw new Error(`${actorId} has no device database`);
  return db;
}

export function readLocalPuzzleStartLedger(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleStartLedgerRow[]> {
  return localSql(s, actorId).query(sql<PuzzleStartLedgerRow>`
    SELECT id, owner_id, idempotency_key, consumed_at
    FROM permissions_quota_ledger
    WHERE quota = ${PUZZLE_START_QUOTA} AND deleted_at IS NULL
    ORDER BY consumed_at ASC, id ASC
  `);
}

export function unnamedKnownPuzzleId(game: TurnHarnessGame): string | null {
  const named = theKnownPuzzle(game).record.id;
  return (
    knownPuzzlesOf(game).find((fixture) => fixture.record.id !== named)?.record
      .id ?? null
  );
}

export const startUnnamedPuzzle = scenarioAction({
  name: 'startUnnamedPuzzle',
  act: async (s, actorId: string, gameId: string) => {
    const puzzleId = unnamedKnownPuzzleId(turnHarnessGameOf(s, gameId));
    if (puzzleId === null) {
      await Promise.resolve(openGamePuzzles.act(s, actorId, gameId));
      return;
    }
    await Promise.resolve(
      openPuzzleLink.act(s, actorId, puzzleLinkTo(puzzleId))
    );
    await pollUntil(
      s,
      async () =>
        (await readPuzzleOnBoard(s, actorId)) === puzzleId &&
        (await readPuzzleProbe(s, actorId))?.interactive === true &&
        (await readLocalPuzzleStartLedger(s, actorId)).length > 0
          ? true
          : null,
      {
        maxMs: WAIT_MS,
        stepMs: POLL_MS,
        description: `${puzzleId} on the board, its start charged`,
      }
    );
  },
});

export const useUpPuzzleStartsToday = scenarioAction({
  name: 'useUpPuzzleStartsToday',
  act: async (s, actorId: string, allowance: number) => {
    const device = localSql(s, actorId);
    const first = (await readLocalPuzzleStartLedger(s, actorId))[0];
    if (first === undefined) {
      throw new Error(`${actorId} has not started a rated puzzle today`);
    }
    const env = deviceMutationEnv(
      first.owner_id,
      await s.harness.client(actorId)
    );
    const server = s.harness.serverSql.sqlClient;
    const capture = await server.transaction(async (tx) => {
      const wrapped = wrapMutationDb(tx, env);
      await writeEarlierStarts(wrapped.tx, first, allowance);
      return wrapped.getCapture();
    });
    await writeEarlierStarts(device, first, allowance);
    const pubsub = s.harness.server.events;
    if (pubsub === null) throw new Error('Puzzle quota fixture needs pubsub');
    await notifyChannels({
      pubsub,
      sql: s.harness.serverSql.sqlClient,
      topics: await topicsFromWriteCapture({
        topicMap: PERMISSIONS_TOPIC_MAP,
        capture,
        ctx: topicMapCtxFromEnv(env),
      }),
      tables: capture.tables,
      now: s.harness.clock.now,
      label: 'puzzle-quota-fixture',
    });
  },
});

async function writeEarlierStarts(
  db: SqlTx,
  first: PuzzleStartLedgerRow,
  allowance: number
): Promise<void> {
  const count = Math.max(0, allowance - 1);
  const rows = Array.from({ length: count }, (_, i) => [
    `quota-fixture-${String(i)}`,
    first.owner_id,
    PUZZLE_START_QUOTA,
    `${PUZZLE_START_QUOTA}:fixture-${String(i)}`,
    1,
    first.consumed_at,
    'fixture',
    first.consumed_at,
    first.consumed_at,
    null,
  ]);
  await runSqlChunks(rows, 50, async (chunk) => {
    await db.run(sql`
      INSERT INTO permissions_quota_ledger (
        id, owner_id, quota, idempotency_key, amount, consumed_at,
        policy_version, created_at, updated_at, deleted_at
      ) VALUES ${bulk(chunk)}
    `);
  });
}

export function readMsUntilNextUtcDay(s: ProductHarness): number {
  const now = s.harness.clock.now();
  return DAY_MS - (now % DAY_MS);
}

export const sleepUntilNextUtcDay = scenarioAction({
  name: 'sleepUntilNextUtcDay',
  act: async (s) => {
    requireVirtualTime(s);
    await s.session.advanceTime(0);
    await sleepThroughTime(s, readMsUntilNextUtcDay(s));
    await s.session.advanceTime(0);
  },
});

export const PUZZLE_ALLOWANCE_ACTIONS = [sleepUntilNextUtcDay];
