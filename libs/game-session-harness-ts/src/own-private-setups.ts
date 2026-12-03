import type { ProductHarness } from '@libs/harness-ts/harness';

const keeping = new WeakMap<ProductHarness, Set<string>>();

export function keepOwnPrivateSetup(s: ProductHarness, actor: string): void {
  const people = keeping.get(s) ?? new Set<string>();
  people.add(actor);
  keeping.set(s, people);
}

export function keepsOwnPrivateSetup(
  s: ProductHarness,
  actor: string
): boolean {
  return keeping.get(s)?.has(actor) === true;
}
