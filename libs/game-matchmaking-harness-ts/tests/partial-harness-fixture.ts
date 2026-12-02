import type { ProductHarness } from '@libs/harness-ts/harness';

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

const OBJECT_MEMBERS = ['session', 'harness', 'probes', 'runtime'] as const;

function hasObjectMembers(candidate: object): boolean {
  return OBJECT_MEMBERS.every(
    (member) => member in candidate && isObject(Reflect.get(candidate, member))
  );
}

function isProductHarness(candidate: unknown): candidate is ProductHarness {
  return (
    isObject(candidate) &&
    'actors' in candidate &&
    candidate.actors instanceof Map &&
    hasObjectMembers(candidate)
  );
}

// A product harness that carries only the members the code under test reads.
// Every member is still checked to be present at runtime, so a test that
// reaches for something it did not provide fails on that member alone.
export function partialProductHarness(
  parts: Readonly<Record<string, unknown>>
): ProductHarness {
  const candidate: unknown = {
    actors: new Map(),
    session: {},
    harness: {},
    probes: { snapshot: null },
    runtime: {},
    ...parts,
  };
  if (!isProductHarness(candidate))
    throw new Error(
      'a partial product harness needs its members to be objects'
    );
  return candidate;
}
