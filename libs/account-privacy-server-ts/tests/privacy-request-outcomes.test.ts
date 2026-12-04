import { expect, test } from 'bun:test';
import { registerPrivacyConsumers } from '@libs/account-privacy-server-ts/privacy-consumers';
import {
  eraseAccount,
  prepareExport,
} from '@libs/account-privacy-shared-ts/messages';
import {
  ERASE_AHEAD_OF_DEADLINE_MS,
  ERASE_WITHIN_MS,
  EXPORT_READY_WITHIN_MS,
  schedulePrivacyRequestDue,
} from '@libs/account-privacy-shared-ts/privacy-deadlines';
import { ACCOUNT_PRIVACY_TABLES } from '@libs/account-privacy-shared-ts/tables';
import type { AccountPrivacyContribution } from '@libs/sub-shared-ts/account-privacy';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';

const ASKED = Date.parse('2026-10-01T00:00:00.000Z');
const MINUTE = 60_000;
const ACCOUNT = 'alice';

const roomsNotUsed = async (): Promise<never> => {
  throw new Error('these tests never reach a room');
};
const NO_ROOMS: RoomServicePort = {
  read: roomsNotUsed,
  setAvailability: roomsNotUsed,
  send: roomsNotUsed,
  disconnect: roomsNotUsed,
  eraseIdentity: roomsNotUsed,
};

type Scenario = {
  readonly request: 'deletion' | 'export';
  readonly rounds: readonly number[];
  readonly erasing?: 'works' | 'fails';
  readonly storage?: 'works' | 'missing';
  readonly preparation?: 'automatic' | 'on-demand';
};

async function judged(scenario: Scenario): Promise<boolean[]> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileSqliteSchema(
      db,
      registerTables([...ACCOUNT_PRIVACY_TABLES])
    );
    await reconcileOutbox(db);
    const outcomes: boolean[] = [];
    const erase: AccountPrivacyContribution['erase'] = async () => {
      if (scenario.erasing === 'fails') throw new Error('storage offline');
    };
    const contribution: AccountPrivacyContribution = {
      name: 'notes',
      snapshot: async () => ({}),
      withdraw: async () => undefined,
      erase,
    };
    const registry = new OutboxConsumerRegistry();
    registerPrivacyConsumers(registry, [contribution], NO_ROOMS, {
      exportPreparation: scenario.preparation ?? 'automatic',
      judged: (onTime) => outcomes.push(onTime),
    });
    let ids = 0;
    const createId = () => `id-${++ids}`;
    await syncOutboxSubscriptions(db, {
      clock: { now: () => ASKED },
      registry,
    });
    await ask(db, scenario.request, createId);
    for (const at of scenario.rounds)
      await drainOutbox({
        db,
        clock: { now: () => at },
        createId,
        registry,
        ...(scenario.storage === 'missing'
          ? {}
          : { objectStore: new ObjectStoreImplInMemory() }),
      });
    return outcomes;
  } finally {
    await db.disconnect();
  }
}

async function ask(
  db: SqlClient,
  request: 'deletion' | 'export',
  createId: () => string
): Promise<void> {
  const asked = new Date(ASKED).toISOString();
  const ctx = { tx: db, env: { now: () => new Date(ASKED), createId } };
  const outbox = new Outbox(ctx);
  if (request === 'export') {
    await db.run(sql`
      INSERT INTO profile_account_privacy (id, owner_id, export_status, requested_at)
      VALUES (${ACCOUNT}, ${ACCOUNT}, ${'Preparing'}, ${asked})
    `);
    await outbox.send({
      id: createId(),
      message: prepareExport({ accountId: ACCOUNT }),
      availableAt: new Date(ASKED + 1_000),
    });
    await schedulePrivacyRequestDue(ctx, {
      accountId: ACCOUNT,
      request: 'export',
      deadlineAtMs: ASKED + EXPORT_READY_WITHIN_MS,
    });
    return;
  }
  const eraseBy = ASKED + ERASE_WITHIN_MS;
  await db.run(sql`
    INSERT INTO profile_account_privacy (id, owner_id, deletion_at, erase_by, export_status, cancellation_status)
    VALUES (${ACCOUNT}, ${ACCOUNT}, ${asked}, ${new Date(eraseBy).toISOString()}, ${'Expired'}, ${'pending'})
  `);
  await outbox.send({
    id: createId(),
    message: eraseAccount({ accountId: ACCOUNT }),
    availableAt: new Date(eraseBy - ERASE_AHEAD_OF_DEADLINE_MS),
  });
  await schedulePrivacyRequestDue(ctx, {
    accountId: ACCOUNT,
    request: 'deletion',
    deadlineAtMs: eraseBy,
  });
}

const EXPORT_DUE = ASKED + EXPORT_READY_WITHIN_MS;
const ERASE_DUE = ASKED + ERASE_WITHIN_MS;

test('an export ready within 24 hours is kept, and counted once', async () => {
  expect(
    await judged({
      request: 'export',
      rounds: [ASKED + MINUTE, EXPORT_DUE + MINUTE],
    })
  ).toEqual([true]);
});

test('an export that fails before its deadline is counted as broken then, once', async () => {
  expect(
    await judged({
      request: 'export',
      storage: 'missing',
      rounds: [ASKED + MINUTE, EXPORT_DUE + MINUTE],
    })
  ).toEqual([false]);
});

test('an export first prepared after its deadline is broken, and counted once', async () => {
  expect(
    await judged({
      request: 'export',
      rounds: [EXPORT_DUE + MINUTE, EXPORT_DUE + 2 * MINUTE],
    })
  ).toEqual([false]);
});

test('an export still not ready at its deadline is broken, and judged no sooner', async () => {
  expect(
    await judged({
      request: 'export',
      preparation: 'on-demand',
      rounds: [EXPORT_DUE - MINUTE],
    })
  ).toEqual([]);
  expect(
    await judged({
      request: 'export',
      preparation: 'on-demand',
      rounds: [EXPORT_DUE + MINUTE, EXPORT_DUE + 2 * MINUTE],
    })
  ).toEqual([false]);
});

test('an export that fails after its deadline is broken, and counted once', async () => {
  expect(
    await judged({
      request: 'export',
      storage: 'missing',
      rounds: [EXPORT_DUE + MINUTE, EXPORT_DUE + 2 * MINUTE],
    })
  ).toEqual([false]);
});

test('an erasure a day ahead of its deadline is kept, and counted once', async () => {
  expect(
    await judged({
      request: 'deletion',
      rounds: [
        ERASE_DUE - ERASE_AHEAD_OF_DEADLINE_MS + MINUTE,
        ERASE_DUE + MINUTE,
      ],
    })
  ).toEqual([true]);
});

test('an erasure that only runs after its deadline is broken, once', async () => {
  expect(
    await judged({
      request: 'deletion',
      rounds: [ERASE_DUE + 5 * MINUTE, ERASE_DUE + 6 * MINUTE],
    })
  ).toEqual([false]);
});

test('an erasure that keeps failing is broken once its deadline passes', async () => {
  expect(
    await judged({
      request: 'deletion',
      erasing: 'fails',
      rounds: [
        ERASE_DUE - ERASE_AHEAD_OF_DEADLINE_MS + MINUTE,
        ERASE_DUE + MINUTE,
        ERASE_DUE + 2 * MINUTE,
      ],
    })
  ).toEqual([false]);
});
