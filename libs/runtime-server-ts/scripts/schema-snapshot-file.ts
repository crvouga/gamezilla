// @io-wall-ok filesystem process environment
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Snapshot } from '@pkgs/db-schema-root-shared-ts/types';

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

export function readSnapshotFile(
  path = SNAPSHOT_PATH
): SchemaSnapshotFile | null {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as SchemaSnapshotFile;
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
    return JSON.parse(result.stdout.toString()) as SchemaSnapshotFile;
  } catch {
    return null;
  }
}
