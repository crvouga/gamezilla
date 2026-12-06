import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { isOwnedName } from '@pkgs/db-indexes-root-shared-ts/naming';
import type { IndexDefinition } from '@pkgs/db-indexes-root-shared-ts/types';

export function isConcurrentlyUnsupportedError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /concurrently/i.test(message);
}

export function renderCreateIndexSql(
  def: IndexDefinition,
  name: string,
  concurrently = true
): string {
  assert.ok(isOwnedName(name), 'render: owned name');
  const cols = def.columns
    .map((c) => `"${c.name}" ${c.order.toUpperCase()}`)
    .join(', ');
  const include =
    def.include.length > 0
      ? ` INCLUDE (${def.include.map((c) => `"${c}"`).join(', ')})`
      : '';
  const pred = def.predicate != null ? ` WHERE ${def.predicate}` : '';
  const concurrentKw = concurrently ? 'CONCURRENTLY ' : '';
  return `CREATE INDEX ${concurrentKw}IF NOT EXISTS "${name}" ON "${def.table}" (${cols})${include}${pred}`;
}

const DECLARED_FINGERPRINT_INDEX_RE = /^ix_[a-z0-9_]+_[0-9a-f]{16}$/;

export function renderDropIndexSql(name: string, concurrently = true): string {
  assert.ok(isOwnedName(name), 'render drop: owned name');
  const concurrentKw = concurrently ? 'CONCURRENTLY ' : '';
  return `DROP INDEX ${concurrentKw}IF EXISTS "${name}"`;
}

export function renderDropRetiredDeclaredIndexSql(
  name: string,
  concurrently = true
): string {
  assert.ok(
    DECLARED_FINGERPRINT_INDEX_RE.test(name),
    'render drop retired declared index: fingerprinted ix_ name'
  );
  const concurrentKw = concurrently ? 'CONCURRENTLY ' : '';
  return `DROP INDEX ${concurrentKw}IF EXISTS "${name}"`;
}
