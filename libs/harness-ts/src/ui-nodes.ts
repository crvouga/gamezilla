import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

export type UiNodeHarness = {
  readonly actors: ReadonlyMap<string, { readonly ui: Driver }>;
};

export function nodeAt(
  s: UiNodeHarness,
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
