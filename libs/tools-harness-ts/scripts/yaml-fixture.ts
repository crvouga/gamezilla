// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { jsonField } from './json-fields';

export type Fixture = Record<string, unknown>;

export function isFixtureRecord(value: unknown): value is Fixture {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readYamlFixture(path: string): Fixture {
  const parsed: unknown = Bun.YAML.parse(readFileSync(path, 'utf8'));
  if (!isFixtureRecord(parsed))
    throw new TypeError(`${path} is not a YAML mapping`);
  return parsed;
}

export function valueAt(root: unknown, ...path: readonly string[]): unknown {
  return path.reduce<unknown>((node, key) => jsonField(node, key), root);
}
