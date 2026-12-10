import type { Config } from '@pkgs/db-indexes-root-shared-ts/config';
import { MIGRATE_RECONCILE_CONFIG } from '@pkgs/db-indexes-root-shared-ts/config';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';
import type { SafetyFixture } from './index-safety-fixtures';
import { SAFETY_CONFIG, safetyManifest } from './index-safety-fixtures';

const ROWS: Readonly<Record<string, number>> = {
  'below row threshold': 9999,
  'at row threshold': 10_000,
  'above row threshold': 10_001,
};
const IMPROVEMENTS: Readonly<Record<string, number>> = {
  'below improvement': 2.99,
  'at improvement': 3,
  'above improvement': 3.01,
};
const MANIFESTS: Readonly<Record<string, WorkloadManifest>> = {
  'duplicate lookup': safetyManifest(['user_id', 'user_id']),
  'per table cap': safetyManifest(['user_id', 'owner_id']),
  'primary lookup': safetyManifest(['id']),
  'primary lookup of live rows': safetyManifest(['deleted_at IS NULL AND id']),
  'reordered lookup': safetyManifest([
    'user_id = ? AND owner_id',
    'owner_id = ? AND user_id',
  ]),
  'narrower lookup': safetyManifest(['user_id', 'user_id = ? AND owner_id']),
  'empty workload': safetyManifest([]),
};

function isPlanningFixture(
  name: string,
  rows: number | undefined,
  improvement: number | undefined,
  manifest: WorkloadManifest | undefined
): boolean {
  return (
    rows !== undefined ||
    improvement !== undefined ||
    manifest !== undefined ||
    name === 'migration on empty table'
  );
}

function estimatedRowsFor(name: string, rows: number | undefined): number {
  if (name === 'migration on empty table') return 0;
  return rows ?? 50_000;
}

function planningConfig(name: string): Partial<Config> {
  return {
    ...SAFETY_CONFIG,
    minTableRows: 10_000,
    ...(name === 'per table cap' ? { maxIndexesPerTable: 1 } : {}),
    ...(name === 'migration on empty table' ? MIGRATE_RECONCILE_CONFIG : {}),
  };
}

export function planningFixture(name: string): SafetyFixture | undefined {
  const rows = ROWS[name];
  const improvement = IMPROVEMENTS[name];
  const manifest = MANIFESTS[name];
  if (!isPlanningFixture(name, rows, improvement, manifest)) return undefined;
  return {
    seed: {
      tables: [{ name: 'notes', estimatedRows: estimatedRowsFor(name, rows) }],
      defaultImprovement: improvement ?? 10,
    },
    manifest: manifest ?? safetyManifest(['user_id']),
    protected: [],
    fault: 'none',
    missingUsage: false,
    config: planningConfig(name),
  };
}
