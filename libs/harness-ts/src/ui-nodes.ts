import type { DriverNode } from '@pkgs/ui-testing-root-shared-ts/driver';

import type { ProductHarness } from './harness';

export function nodeAt(
  s: ProductHarness,
  actorId: string,
  path: readonly string[]
): DriverNode | null {
  const handle = s.actors.get(actorId);
  if (handle === undefined) return null;
  const [head, ...rest] = path;
  let node = handle.ui.get(head ?? '');
  for (const segment of rest) node = node.get(segment);
  return node;
}

export function nodeKey(actorId: string, path: readonly string[]): string {
  return `${actorId}/${path.join('>')}`;
}
