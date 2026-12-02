import { PRODUCT, type ProductIdentity } from './product-identity.ts';

export const IDENTITY_PLACEHOLDERS = ['namespace', 'domain', 'brand'] as const;

const MAX_IDENTITY_VALUES = 1_000_000;

export function resolveIdentityString(
  value: string,
  identity: ProductIdentity = PRODUCT
): string {
  return value
    .replaceAll('{namespace}', identity.technical.namespace)
    .replaceAll('{domain}', identity.brand.domain)
    .replaceAll('{brand}', identity.brand.name);
}

export function resolveIdentityPlaceholders<T>(
  value: T,
  identity?: ProductIdentity
): T;
export function resolveIdentityPlaceholders(
  value: unknown,
  identity: ProductIdentity = PRODUCT
): unknown {
  return walk(value, identity);
}

type Slot = {
  readonly source: unknown;
  readonly place: (resolved: unknown) => void;
};

function walk(value: unknown, identity: ProductIdentity): unknown {
  const root: { value: unknown } = { value: undefined };
  const pending: Slot[] = [
    {
      source: value,
      place: (resolved) => {
        root.value = resolved;
      },
    },
  ];
  for (let visited = 0; visited < MAX_IDENTITY_VALUES; visited++) {
    const slot = pending.pop();
    if (slot === undefined) return root.value;
    for (const child of expand(slot, identity)) pending.push(child);
  }
  if (pending.length === 0) return root.value;
  throw new RangeError(
    `identity placeholders exceed ${MAX_IDENTITY_VALUES} values`
  );
}

// Children come back in reverse so the stack hands them out in source order:
// each container receives its entries in the order they appear in the source.
function expand(slot: Slot, identity: ProductIdentity): Slot[] {
  const { source, place } = slot;
  if (typeof source === 'string') {
    place(resolveIdentityString(source, identity));
    return [];
  }
  if (Array.isArray(source)) return expandArray(source, place);
  if (source !== null && typeof source === 'object')
    return expandObject(source, place, identity);
  place(source);
  return [];
}

function expandArray(
  source: readonly unknown[],
  place: (resolved: unknown) => void
): Slot[] {
  const out: unknown[] = [];
  place(out);
  return source
    .map(
      (item): Slot => ({
        source: item,
        place: (resolved) => {
          out.push(resolved);
        },
      })
    )
    .reverse();
}

function expandObject(
  source: object,
  place: (resolved: unknown) => void,
  identity: ProductIdentity
): Slot[] {
  const out: Record<string, unknown> = {};
  place(out);
  return Object.entries(source)
    .map(
      ([key, item]): Slot => ({
        source: item,
        place: (resolved) =>
          defineEntry(out, resolveIdentityString(key, identity), resolved),
      })
    )
    .reverse();
}

// Defines an own enumerable data property, as Object.fromEntries does, so a
// key such as "__proto__" stays an ordinary entry.
function defineEntry(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
