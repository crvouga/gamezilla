import { describe, expect, test } from 'bun:test';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type {
  ActionResult,
  IndexInfo,
  OwnedIndexName,
  OwnedMeta,
  PlanAction,
  UsageInfo,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { asOwnedIndexName } from '@pkgs/db-indexes-root-shared-ts/types';
import {
  fixedClock,
  RECORDED_EPOCH,
  RecordingPort,
  type RecordingPortSeed,
} from './recording-port';

const DAY_MS = 24 * 60 * 60 * 1000;
const NO_QUERIES: WorkloadManifest = { version: 1, queries: [] };
const STALE_A = asOwnedIndexName('autoidx_notes_aaaaaaaa');
const STALE_B = asOwnedIndexName('autoidx_notes_bbbbbbbb');

function ownedIndex(name: string, column: string): IndexInfo {
  return {
    name,
    table: 'notes',
    columns: [column],
    include: [],
    predicate: null,
    isUnique: false,
    isPrimary: false,
    isValid: true,
    isOwned: true,
  };
}

function retiredMeta(name: OwnedIndexName, epoch: string | null): OwnedMeta {
  return {
    name,
    deprecatedAt: 0,
    usageAtDeprecation: 0,
    usageEpoch: epoch,
    payload: '{}',
  };
}

function quietUsage(name: string, epoch: string | null): UsageInfo {
  return { name, scans: 0, epoch };
}

function twoRetiredSeed(epoch: string | null): RecordingPortSeed {
  return {
    indexes: [
      ownedIndex(STALE_A, 'user_id'),
      ownedIndex(STALE_B, 'created_at'),
    ],
    tables: [{ name: 'notes', estimatedRows: 50_000 }],
    usage: [quietUsage(STALE_A, epoch), quietUsage(STALE_B, epoch)],
    metas: [retiredMeta(STALE_A, epoch), retiredMeta(STALE_B, epoch)],
  };
}

class LeaseStolenAfterFirstAction extends RecordingPort {
  override async execute(
    action: PlanAction,
    deadline: number
  ): Promise<ActionResult> {
    const result = await super.execute(action, deadline);
    this.seizeLease('reconcile-other');
    return result;
  }
}

function reconcileAt(db: RecordingPort, day: number, leaseOwner: string) {
  return reconcileIndexes({
    manifest: NO_QUERIES,
    db,
    clock: fixedClock(day * DAY_MS),
    deadlineMs: 60_000,
    leaseOwner,
  });
}

describe('reconcile lease', () => {
  test('a reconciler that cannot take the lease executes nothing', async () => {
    const db = new RecordingPort({
      ...twoRetiredSeed(RECORDED_EPOCH),
      leaseHeldBy: 'reconcile-other',
    });
    const report = await reconcileAt(db, 31, 'reconcile-me');
    expect(db.executed).toEqual([]);
    expect(db.writtenMeta).toEqual([]);
    expect(report.completed).toEqual([]);
    expect(report.remaining.length).toBeGreaterThan(0);
    expect(report.notes).toContain(
      'lease held by another reconciler: nothing executed'
    );
  });

  test('a reconciler that loses its lease mid-run stops before the next action', async () => {
    const db = new LeaseStolenAfterFirstAction(twoRetiredSeed(RECORDED_EPOCH), {
      mutable: true,
    });
    const report = await reconcileAt(db, 31, 'reconcile-me');
    expect(db.executed).toHaveLength(1);
    expect(report.completed).toHaveLength(1);
    expect(report.remaining).toHaveLength(1);
    expect(report.notes).toContain('lease lost: another reconciler took over');
  });

  test('the lease is released when a run ends so the next reconciler can start', async () => {
    const db = new RecordingPort(twoRetiredSeed(RECORDED_EPOCH), {
      mutable: true,
    });
    await reconcileAt(db, 31, 'reconcile-me');
    expect(await db.holdReconcileLease('reconcile-next', 60_000)).toBe(true);
  });
});

describe('untracked usage statistics', () => {
  test('a retired index is kept when the database cannot tell whether its counters were reset', async () => {
    const db = new RecordingPort(twoRetiredSeed(null), { mutable: true });
    const report = await reconcileAt(db, 365, 'reconcile-me');
    expect(db.executed.filter((a) => a.kind === 'drop')).toEqual([]);
    expect(
      report.notes.filter((n) => n.startsWith('USAGE_UNTRACKED:'))
    ).toHaveLength(2);
  });
});
