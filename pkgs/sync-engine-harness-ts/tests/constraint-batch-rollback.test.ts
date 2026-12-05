import { expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { pendingNote } from '@pkgs/sync-engine-harness-ts/mutations';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import { openRollbackHost } from './postgres-rollback-host';

const duplicateNote = defineMutation({
  name: 'duplicateNote',
  args: z.object({}),
  constraintErrors: {
    notes_pkey: { code: 'NOTE_EXISTS', message: 'The note already exists.' },
  },
  async run({ tx, env }) {
    await tx.run(
      sql`INSERT INTO folders (id, title, owner_id) VALUES (${'refused-folder'}, ${'Refused work'}, ${env.actorId})`
    );
    await tx.run(
      sql`INSERT INTO notes (id, title, body, owner_id) VALUES (${'Groceries'}, ${'Groceries'}, ${'refused'}, ${env.actorId})`
    );
  },
});

type RollbackHost = { readonly db: SqlClient };

const BatchVerdicts = z.object({
  verdicts: z.array(
    z.object({ status: z.string(), code: z.string().optional() })
  ),
});

function openRollbackApp(host: RollbackHost) {
  let id = 0;
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => host.db,
    queries: {},
    mutations: mutationRegistry([pendingNote, duplicateNote]),
    now: () => 1700000000000,
    createId: () => `constraint-${++id}`,
  });
}

function rollbackBatchBody(): string {
  return JSON.stringify({
    mutations: ['milk', 'refused', 'bread'].map((body, index) => ({
      id: `change-${index}`,
      name: body === 'refused' ? duplicateNote.name : pendingNote.name,
      args: JSON.stringify(
        body === 'refused' ? {} : { id: 'Groceries', title: 'Groceries', body }
      ),
      clientId: 'phone',
      seq: index + 1,
      createdAt: '2023-11-14T22:13:20.000Z',
      originTraceparent: null,
    })),
  });
}

async function expectRollbackState(host: RollbackHost): Promise<void> {
  expect(
    await host.db.query(sql<{ body: string }>`SELECT body FROM notes`)
  ).toEqual([{ body: 'bread' }]);
  expect(
    await host.db.query(sql<{ id: string }>`SELECT id FROM folders`)
  ).toEqual([]);
  expect(
    await host.db.query(
      sql<{ code: string }>`SELECT code FROM sync_engine_write_rejections`
    )
  ).toEqual([{ code: 'NOTE_EXISTS' }]);
}

test.each(['pool', 'session', 'bun'] as const)(
  'a real constraint refusal undoes earlier work and leaves its batch usable (%s)',
  async (driver) => {
    // regression: sync-native-postgres-constraint-refusal-retried
    await using host = await openRollbackHost(driver);
    const app = openRollbackApp(host);
    const response = await app.request('http://test/mutations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      },
      body: rollbackBatchBody(),
    });
    expect(response.status).toBe(200);
    const result = BatchVerdicts.parse(await response.json());
    expect(result.verdicts.map((v) => v.status)).toEqual([
      'applied',
      'rejected',
      'applied',
    ]);
    expect(result.verdicts[1]?.code).toBe('NOTE_EXISTS');
    await expectRollbackState(host);
  },
  30000
);
