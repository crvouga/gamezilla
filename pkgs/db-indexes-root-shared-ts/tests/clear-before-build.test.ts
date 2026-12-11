import { describe, expect, test } from 'bun:test';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { planIndexes } from '@pkgs/db-indexes-root-shared-ts/plan';
import type {
  Candidate,
  IndexInfo,
  OwnedMeta,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { fixedClock, RECORDED_EPOCH, RecordingPort } from './recording-port';

const SQL = 'SELECT id FROM notes WHERE user_id = ?';
const MANIFEST: WorkloadManifest = {
  version: 1,
  queries: [
    {
      name: 'notes_by_user',
      hydrates: ['notes'],
      statements: [
        { index: 0, sql: SQL, fingerprint: fingerprintSql(SQL), weight: 1 },
      ],
    },
  ],
};
const TABLES = [{ name: 'notes', estimatedRows: 50_000 }];
const CLOCK = fixedClock(1_700_000_000_000);
const CONFIG = { minTableRows: 1 };

function invalidIndex(c: Candidate): IndexInfo {
  return {
    name: c.name,
    table: c.definition.table,
    columns: c.definition.columns.map((col) => col.name),
    include: [...c.definition.include],
    predicate: c.definition.predicate,
    isUnique: false,
    isPrimary: false,
    isValid: false,
    isOwned: true,
  };
}

function deprecatedMeta(c: Candidate): OwnedMeta {
  return {
    name: c.name,
    deprecatedAt: 0,
    usageAtDeprecation: 0,
    usageEpoch: RECORDED_EPOCH,
    payload: '{}',
  };
}

function columnsOf(c: Candidate): readonly string[] {
  return c.definition.columns.map((col) => col.name);
}

async function desiredForNotes(): Promise<readonly Candidate[]> {
  const first = await planIndexes({
    manifest: MANIFEST,
    db: new RecordingPort({
      tables: TABLES,
      usage: [],
      metas: [],
      indexes: [],
    }),
    clock: CLOCK,
    config: CONFIG,
  });
  return first.desired;
}

describe('deprecation is cleared before any build', () => {
  // regression: rebuild-keeps-stale-deprecation
  test('an invalid, deprecated notes(user_id) index is undeprecated before it is repaired and rebuilt', async () => {
    const desired = await desiredForNotes();
    expect(desired.map(columnsOf)).toEqual([['user_id']]);
    const { actions } = await planIndexes({
      manifest: MANIFEST,
      db: new RecordingPort({
        tables: TABLES,
        usage: [],
        indexes: desired.map(invalidIndex),
        metas: desired.map(deprecatedMeta),
      }),
      clock: CLOCK,
      config: CONFIG,
    });
    expect(actions.map((a) => a.kind)).toEqual([
      'clear_deprecation',
      'repair_invalid',
      'create',
    ]);
  });
});
