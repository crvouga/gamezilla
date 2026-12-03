import type { SqlFragment } from '@pkgs/sql-root-shared-ts/sql';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';

const NAMESPACE = /^(?:[a-z][a-z0-9-]{0,31}\/)?$/;

export function isPuzzleNamespace(namespace: string): boolean {
  return NAMESPACE.test(namespace);
}

export function puzzleNamespaceOf(puzzleId: string): string {
  const slash = puzzleId.indexOf('/');
  return slash < 0 ? '' : puzzleId.slice(0, slash + 1);
}

export function inPuzzleNamespace(
  puzzleId: string,
  namespace: string
): boolean {
  return puzzleNamespaceOf(puzzleId) === namespace;
}

export function puzzleOwnerKey(namespace: string, ownerId: string): string {
  return `${namespace}${ownerId}`;
}

export function puzzleNamespaceCondition(
  namespace: string,
  column = 'id'
): SqlFragment {
  if (!isPuzzleNamespace(namespace))
    throw new Error(`"${namespace}" is not a puzzle namespace`);
  return namespace === ''
    ? sql<void>`${raw(column)} NOT LIKE '%/%'`
    : sql<void>`${raw(column)} LIKE ${`${namespace}%`}`;
}
