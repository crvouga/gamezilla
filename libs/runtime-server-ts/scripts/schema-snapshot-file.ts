// @io-wall-ok filesystem process environment
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  COLUMN_TYPES,
  type ColumnType,
  type Snapshot,
} from '@pkgs/db-schema-root-shared-ts/types';

export type SchemaSnapshotFile = {
  readonly release: number;
  readonly snapshot: Snapshot;
};

export const SNAPSHOT_PATH = resolve(
  import.meta.dir,
  '..',
  'schema-snapshot.json'
);

export const SNAPSHOT_REPO_PATH = 'libs/runtime-server-ts/schema-snapshot.json';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMapOf(value: unknown, check: (entry: unknown) => boolean): boolean {
  return isRecord(value) && Object.values(value).every(check);
}

function isArrayOf(
  value: unknown,
  check: (entry: unknown) => boolean
): boolean {
  return Array.isArray(value) && value.every(check);
}

function isColumnType(value: unknown): value is ColumnType {
  return COLUMN_TYPES.some((type) => type === value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isNamedNote(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value['name'] === 'string' &&
    typeof value['note'] === 'string'
  );
}

function isRetiredColumn(value: unknown): boolean {
  return (
    isRecord(value) &&
    isColumnType(value['type']) &&
    typeof value['note'] === 'string'
  );
}

function isPhysicalOverride(value: unknown): boolean {
  return (
    isRecord(value) &&
    isOptionalString(value['postgres']) &&
    isOptionalString(value['sqlite'])
  );
}

function isIndexDef(value: unknown): boolean {
  return (
    isArrayOf(value, (column) => typeof column === 'string') &&
    Array.isArray(value) &&
    value.length > 0
  );
}

function isSnapshot(value: unknown): value is Snapshot {
  return (
    isRecord(value) &&
    isMapOf(value['tables'], (table) => isMapOf(table, isColumnType)) &&
    isMapOf(value['retiredColumns'], (table) =>
      isMapOf(table, isRetiredColumn)
    ) &&
    isMapOf(value['physicalOverrides'], (table) =>
      isMapOf(table, isPhysicalOverride)
    ) &&
    isArrayOf(value['retiredTables'], isNamedNote) &&
    isArrayOf(value['indexes'], isIndexDef) &&
    isArrayOf(value['uniqueIndexes'], isIndexDef)
  );
}

function parseSnapshotFile(value: unknown): SchemaSnapshotFile | null {
  if (!isRecord(value)) return null;
  const release = value['release'];
  const snapshot = value['snapshot'];
  if (typeof release !== 'number' || !Number.isSafeInteger(release)) {
    return null;
  }
  return isSnapshot(snapshot) ? { release, snapshot } : null;
}

export function readSnapshotFile(
  path = SNAPSHOT_PATH
): SchemaSnapshotFile | null {
  if (!existsSync(path)) return null;
  const file = parseSnapshotFile(JSON.parse(readFileSync(path, 'utf8')));
  if (file === null) {
    throw new Error(
      `schema snapshot at ${path} does not have the snapshot shape`
    );
  }
  return file;
}

export function serializeSnapshotFile(file: SchemaSnapshotFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

export function readBaselineSnapshot(
  ref = process.env['PR_BASE'] || 'origin/main'
): SchemaSnapshotFile | null {
  const result = Bun.spawnSync(
    ['git', 'show', `${ref}:${SNAPSHOT_REPO_PATH}`],
    { stdout: 'pipe', stderr: 'ignore' }
  );
  if (result.exitCode !== 0) return null;
  try {
    return parseSnapshotFile(JSON.parse(result.stdout.toString()));
  } catch {
    return null;
  }
}
