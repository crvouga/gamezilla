import { describe, expect, test } from 'bun:test';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type {
  OwnedMeta,
  UsageInfo,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { asOwnedIndexName } from '@pkgs/db-indexes-root-shared-ts/types';
import { fixedClock, RecordingPort } from './recording-port';

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE = asOwnedIndexName('autoidx_notes_deadbeef');
const NO_QUERIES: WorkloadManifest = { version: 1, queries: [] };

function retiringPort(
  usage: UsageInfo,
  meta: Omit<OwnedMeta, 'name' | 'payload' | 'deprecatedAt'>
): RecordingPort {
  return new RecordingPort(
    {
      indexes: [
        {
          name: STALE,
          table: 'notes',
          columns: ['user_id'],
          include: [],
          predicate: null,
          isUnique: false,
          isPrimary: false,
          isValid: true,
          isOwned: true,
        },
      ],
      tables: [{ name: 'notes', estimatedRows: 50_000 }],
      usage: [usage],
      metas: [{ name: STALE, deprecatedAt: 0, payload: '{}', ...meta }],
    },
    { mutable: true }
  );
}

function reconcileAt(db: RecordingPort, day: number) {
  return reconcileIndexes({
    leaseOwner: 'test-reconciler',
    manifest: NO_QUERIES,
    db,
    clock: fixedClock(day * DAY_MS),
    deadlineMs: 60_000,
  });
}

describe('statistics reset during retirement', () => {
  test('a counter below its baseline restarts the window, and the index is dropped once the new window is quiet', async () => {
    const db = retiringPort(
      { name: STALE, scans: 0, epoch: 'e1' },
      { usageAtDeprecation: 9, usageEpoch: 'e1' }
    );
    const first = await reconcileAt(db, 31);
    expect(first.notes.some((n) => n.includes('stats reset'))).toBe(true);
    expect(db.executed.filter((a) => a.kind === 'drop')).toEqual([]);
    const later = await reconcileAt(db, 62);
    expect(later.completed.filter((a) => a.kind === 'drop')).toHaveLength(1);
  });

  test('a reset that returns the counter to its baseline still restarts the window because the stats epoch moved', async () => {
    const db = retiringPort(
      { name: STALE, scans: 0, epoch: 'reset-2@boot-1' },
      { usageAtDeprecation: 0, usageEpoch: 'reset-1@boot-1' }
    );
    const report = await reconcileAt(db, 31);
    expect(report.notes.some((n) => n.includes('stats reset'))).toBe(true);
    expect(db.executed.filter((a) => a.kind === 'drop')).toEqual([]);
    expect(db.writtenMeta.at(-1)?.usageEpoch).toBe('reset-2@boot-1');
  });

  test('an unchanged counter in the same epoch lets the drop through', async () => {
    const db = retiringPort(
      { name: STALE, scans: 4, epoch: 'reset-1@boot-1' },
      { usageAtDeprecation: 4, usageEpoch: 'reset-1@boot-1' }
    );
    const report = await reconcileAt(db, 31);
    expect(report.completed.filter((a) => a.kind === 'drop')).toHaveLength(1);
  });

  test('a deprecated index with no recorded baseline is re-baselined instead of stranded', async () => {
    const db = retiringPort(
      { name: STALE, scans: 3, epoch: 'e1' },
      { usageAtDeprecation: null, usageEpoch: 'e1' }
    );
    const first = await reconcileAt(db, 31);
    expect(db.executed.filter((a) => a.kind === 'drop')).toEqual([]);
    expect(first.notes.some((n) => n.includes('window refreshed'))).toBe(true);
    const later = await reconcileAt(db, 62);
    expect(later.completed.filter((a) => a.kind === 'drop')).toHaveLength(1);
  });
});
