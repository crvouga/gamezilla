import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PRODUCT,
  parseProductIdentity,
  productIdentitySchema,
} from '@libs/product-identity-shared-ts/product-identity';
import { z } from 'zod';

type JsonSchema = {
  type?: string | undefined;
  required?: string[] | undefined;
  properties?: Record<string, JsonSchema> | undefined;
  items?: JsonSchema | undefined;
};

const jsonSchema: z.ZodType<JsonSchema> = z.lazy(() =>
  z.object({
    type: z.string().optional(),
    required: z.array(z.string()).optional(),
    properties: z.record(z.string(), jsonSchema).optional(),
    items: jsonSchema.optional(),
  })
);

const SCHEMA = jsonSchema.parse(
  JSON.parse(
    readFileSync(
      join(
        import.meta.dir,
        '../../product-identity/product-identity.schema.json'
      ),
      'utf8'
    )
  )
);

const MAX_SCHEMA_NODES = 10_000;

type Entry = readonly [path: readonly string[], leaf: unknown];
type Frame = { readonly path: readonly string[]; readonly node: JsonSchema };

// Flattens a schema into ordered (path, leaf) pairs, so two schemas have the
// same shape exactly when their flattened entries are equal.
function shape(root: JsonSchema): Entry[] {
  const entries: Entry[] = [];
  const pending: Frame[] = [{ path: [], node: root }];
  for (let visited = 0; visited < MAX_SCHEMA_NODES; visited++) {
    const frame = pending.pop();
    if (frame === undefined) return entries;
    for (const child of shapeFrame(frame, entries).reverse())
      pending.push(child);
  }
  throw new RangeError(`schema exceeds ${MAX_SCHEMA_NODES} nodes`);
}

function shapeFrame(frame: Frame, entries: Entry[]): Frame[] {
  const { path, node } = frame;
  if (node.properties !== undefined) {
    entries.push([[...path, 'required'], [...(node.required ?? [])].sort()]);
    return Object.entries(node.properties)
      .filter(([key]) => key !== '$schema')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => ({
        path: [...path, 'properties', key],
        node: child,
      }));
  }
  if (node.items !== undefined) {
    return [{ path: [...path, 'items'], node: node.items }];
  }
  entries.push([path, node.type]);
  return [];
}

describe('the product identity', () => {
  test('the repository file satisfies the neutral schema the TypeScript reader enforces', () => {
    const fromZod = jsonSchema.parse(z.toJSONSchema(productIdentitySchema));
    expect(shape(fromZod)).toEqual(shape(SCHEMA));
    expect(parseProductIdentity(PRODUCT)).toEqual(PRODUCT);
  });

  // regression: identity-svg-trailing-whitespace
  test('a configured SVG ending in a newline is normalized without accepting trailing markup', () => {
    const identity = (markSvg: string) => ({
      ...PRODUCT,
      brand: { ...PRODUCT.brand, markSvg },
    });
    expect(parseProductIdentity(identity('<svg></svg>\n')).brand.markSvg).toBe(
      '<svg></svg>'
    );
    expect(() =>
      parseProductIdentity(identity('<svg></svg>\n<script></script>'))
    ).toThrow('brand.markSvg');
    expect(() => parseProductIdentity(identity('  \n'))).toThrow(
      'brand.markSvg'
    );
  });

  test('an identity breaking the schema is refused with the field named', () => {
    expect(() =>
      parseProductIdentity({
        ...PRODUCT,
        technical: { namespace: 'Has Spaces' },
      })
    ).toThrow('technical.namespace');
    expect(() =>
      parseProductIdentity({
        ...PRODUCT,
        brand: { ...PRODUCT.brand, domain: 'nodot' },
      })
    ).toThrow('brand.domain');
  });
});

// regression: identity-svg-trailing-newline-blocks-ci
test('a logo read from an SVG file accepts its final newline', () => {
  const markSvg =
    '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>\n';
  const input = { ...PRODUCT, brand: { ...PRODUCT.brand, markSvg } };
  expect(parseProductIdentity(input).brand.markSvg).toBe(markSvg.trim());
});

test('logo whitespace acceptance still rejects content outside the SVG document', () => {
  for (const markSvg of [
    'not an svg',
    '<svg></svg>unexpected',
    'unexpected<svg></svg>',
  ]) {
    expect(() =>
      parseProductIdentity({ ...PRODUCT, brand: { ...PRODUCT.brand, markSvg } })
    ).toThrow('brand.markSvg');
  }
});
