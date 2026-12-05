import { expect, test } from 'bun:test';
import { multiplayerGames } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { harnessPostgresSchemas } from '@libs/harness-ts/postgres-schemas';
import { harnessPostgresSeedSource } from '@libs/harness-ts/postgres-seed-fingerprint';
import { composeHarnessSlices } from '@libs/harness-ts/slices';
import { defineSub } from '@libs/sub-shared-ts/manifest';
import type { Snapshot } from '@pkgs/db-schema-root-shared-ts/types';
import { computeHarnessMockingbirdPostgresSeedFingerprint } from '@pkgs/sql-client-root-harness-ts/boot-harness-mockingbird-postgres';

const FIXED = {
  name: 'schema-inputs',
  migrate: 'unchanged migration source',
  authSecret: 'unchanged harness secret',
  authSource: 'unchanged auth source',
};
function fingerprint(schemas: readonly Snapshot[]) {
  return computeHarnessMockingbirdPostgresSeedFingerprint({
    fingerprintSource: harnessPostgresSeedSource({ ...FIXED, schemas }),
  });
}

function changedDeclarations(
  snapshot: Snapshot,
  table: string
): readonly Snapshot[] {
  const columns = snapshot.tables[table] ?? {};
  return [
    {
      ...snapshot,
      tables: {
        ...snapshot.tables,
        [table]: { ...columns, seed_nullable_column: 'text' },
      },
    },
    { ...snapshot, indexes: [...snapshot.indexes, [table, 'id']] },
    { ...snapshot, uniqueIndexes: [...snapshot.uniqueIndexes, [table, 'id']] },
    {
      ...snapshot,
      physicalOverrides: {
        ...snapshot.physicalOverrides,
        [table]: { id: { postgres: 'text' } },
      },
    },
  ];
}

test('every migrated framework contributes complete declarations to seed compatibility', () => {
  const composition = composeHarnessSlices('schema-inputs', []);
  const snapshots = harnessPostgresSchemas(composition.app).map((entry) =>
    entry.schema.snapshot()
  );
  const tableNames = snapshots.flatMap((snapshot) =>
    Object.keys(snapshot.tables)
  );
  for (const required of [
    'sync_engine_mutations_applied',
    'outbox_events',
    'matchmaking_waiting',
    'kv',
    'entity_store',
    'idp_users',
    'auth_users',
  ])
    expect(tableNames).toContain(required);
  const baseline = fingerprint(snapshots);
  for (const [index, snapshot] of snapshots.entries()) {
    const table = Object.keys(snapshot.tables)[0];
    if (table === undefined)
      throw new Error('A migrated registry must contain tables');
    for (const changed of changedDeclarations(snapshot, table)) {
      const next = snapshots.map((current, at) =>
        at === index ? changed : current
      );
      expect(fingerprint(next)).not.toBe(baseline);
    }
  }
});

const friends = {
  name: 'friends',
  sub: defineSub({
    name: 'friends',
    tables: [],
    queries: [],
    topicMap: {},
    mutations: async () => [],
  }),
} satisfies Parameters<typeof composeHarnessSlices>[1][number];
const matchHistory = {
  name: 'game-session',
  sub: defineSub({
    name: 'game-session',
    tables: [multiplayerGames],
    queries: [],
    topicMap: {},
    mutations: async () => [],
  }),
} satisfies Parameters<typeof composeHarnessSlices>[1][number];

test('friends-only and full compositions each migrate match history once', () => {
  for (const slices of [[friends], [friends, matchHistory]]) {
    const app = composeHarnessSlices('friends', slices).app;
    const tables = harnessPostgresSchemas(app).flatMap(({ schema }) =>
      Object.keys(schema.snapshot().tables)
    );
    expect(
      tables.filter((table) => table === multiplayerGames.name)
    ).toHaveLength(1);
  }
});
