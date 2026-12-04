// @io-wall-ok filesystem process
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveIdentityPlaceholders } from '@libs/product-identity-shared-ts/identity-placeholders';
import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { HarnessSystemSnapshot } from '@pkgs/harness-console-shared-ts/system-snapshot';
import { parseHarnessSystemSnapshotJson } from '@pkgs/harness-console-shared-ts/system-snapshot-schema';

const FIXTURES_DIR = join(process.cwd(), 'fixtures/snapshots');

export function resolveHarnessSnapshotPath(id: string): string {
  const safe = id.trim();
  if (safe.length === 0 || /[\\/]/.test(safe) || safe.includes('..')) {
    throw new Error(`resolveHarnessSnapshotPath: invalid snapshot id '${id}'`);
  }
  return join(FIXTURES_DIR, `${safe}.json`);
}

export function parseHarnessSnapshotFixture(
  text: string
): HarnessSystemSnapshot {
  return parseHarnessSystemSnapshotJson(
    JSON.stringify(resolveIdentityPlaceholders(JSON.parse(text)))
  );
}

export function harnessSnapshotFixtureText(
  snapshot: HarnessSystemSnapshot
): string {
  return `${JSON.stringify(withNamespacePlaceholder(snapshot), null, 2)}\n`;
}

const NAMESPACED_KEY = new RegExp(`^${NAMESPACE}(?=[.:_])`);

const SNAPSHOT_NODE_LIMIT = 1_000_000;

function isContainer(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

function containerChildren(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  if (isContainer(value)) return Object.values(value);
  return [];
}

function rebuildContainer(
  node: object,
  resolve: (value: unknown) => unknown
): object {
  if (Array.isArray(node)) return node.map(resolve);
  return Object.fromEntries(
    Object.entries(node).map(([key, item]) => [
      key.replace(NAMESPACED_KEY, '{namespace}'),
      resolve(item),
    ])
  );
}

function withNamespacePlaceholder(root: unknown): unknown {
  const containers: object[] = [];
  const pending: { readonly value: unknown }[] = [{ value: root }];
  for (let visited = 0; visited < SNAPSHOT_NODE_LIMIT; visited++) {
    const next = pending.pop();
    if (next === undefined) break;
    if (!isContainer(next.value)) continue;
    containers.push(next.value);
    pending.push(...containerChildren(next.value).map((value) => ({ value })));
  }
  if (pending.length > 0)
    throw new Error('harness snapshot is too large to write a fixture');
  const rebuilt = new Map<object, object>();
  const resolve = (value: unknown): unknown =>
    isContainer(value) ? (rebuilt.get(value) ?? value) : value;
  for (let index = containers.length - 1; index >= 0; index--) {
    const node = present(containers[index], 'containers[index]');
    rebuilt.set(node, rebuildContainer(node, resolve));
  }
  return resolve(root);
}

export function readHarnessSystemSnapshot(id: string): HarnessSystemSnapshot {
  const path = resolveHarnessSnapshotPath(id);
  return parseHarnessSnapshotFixture(readFileSync(path, 'utf8'));
}

export function writeHarnessSystemSnapshot(
  id: string,
  snapshot: HarnessSystemSnapshot
): void {
  const path = resolveHarnessSnapshotPath(id);
  mkdirSync(FIXTURES_DIR, { recursive: true });
  writeFileSync(path, harnessSnapshotFixtureText(snapshot), 'utf8');
}
