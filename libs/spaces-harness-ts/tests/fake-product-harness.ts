import type { ProductHarness } from '@libs/harness-ts/harness';

/**
 * The parts of a product harness a test fakes. Anything left out is an empty
 * stand-in, so a test only states the surface its subject reads.
 */
export type FakeHarnessParts = {
  readonly actors: Map<string, object>;
  readonly harness?: object;
  readonly session?: object;
  readonly runtime?: object;
};

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

const OBJECT_PARTS = ['harness', 'session', 'probes', 'runtime'] as const;

function hasObjectParts(candidate: object): boolean {
  return OBJECT_PARTS.every(
    (part) => part in candidate && isObject(Reflect.get(candidate, part))
  );
}

function isProductHarness(candidate: unknown): candidate is ProductHarness {
  return (
    isObject(candidate) &&
    'actors' in candidate &&
    candidate.actors instanceof Map &&
    hasObjectParts(candidate)
  );
}

export function fakeProductHarness(parts: FakeHarnessParts): ProductHarness {
  const candidate: unknown = {
    actors: parts.actors,
    harness: parts.harness ?? {},
    session: parts.session ?? {},
    probes: { snapshot: null },
    runtime: parts.runtime ?? {},
  };
  if (!isProductHarness(candidate))
    throw new Error('the fake product harness is missing a part');
  return candidate;
}
