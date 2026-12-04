import { readFileSync } from 'node:fs';

export type PackageManifest = {
  readonly name: string | undefined;
  readonly game: string | undefined;
  readonly gameApi: readonly string[] | undefined;
  readonly specParts: number | undefined;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(
  record: Record<string, unknown>,
  key: string
): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function numberField(
  record: Record<string, unknown>,
  key: string
): number | undefined {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
}

function stringListField(
  record: Record<string, unknown>,
  key: string
): readonly string[] | undefined {
  const value = record[key];
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === 'string');
}

export function parsePackageManifest(text: string): PackageManifest {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) throw new Error('package manifest is not an object');
  return {
    name: stringField(parsed, 'name'),
    game: stringField(parsed, 'game'),
    gameApi: stringListField(parsed, 'gameApi'),
    specParts: numberField(parsed, 'specParts'),
  };
}

export function readPackageManifest(path: string): PackageManifest {
  return parsePackageManifest(readFileSync(path, 'utf8'));
}
