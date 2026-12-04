// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { CATEGORIES, type Category } from './package-names';
import type { WorkspaceExports } from './private-package-imports';

export type Manifest = WorkspaceExports & {
  readonly name?: string | undefined;
  readonly category?: string | undefined;
  readonly language?: string | undefined;
  readonly platforms?: unknown;
  readonly game?: string | undefined;
  readonly gameRegistry?: boolean | undefined;
  readonly gamePlugins?: boolean | undefined;
  readonly gameApi?: readonly string[] | undefined;
  readonly dependencies?: Record<string, string> | undefined;
  readonly devDependencies?: Record<string, string> | undefined;
};

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function stringListOf(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter(
    (item): item is string => typeof item === 'string'
  );
  return strings.length === value.length ? strings : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringMapOf(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string'
  );
  return entries.length === Object.keys(value).length
    ? Object.fromEntries(entries)
    : undefined;
}

type ExportsField = NonNullable<WorkspaceExports['exports']>;

function isExportsShape(value: unknown): value is ExportsField {
  return typeof value === 'string' || Array.isArray(value) || isRecord(value);
}

function exportsOf(value: unknown): WorkspaceExports['exports'] {
  if (value === null) return null;
  return isExportsShape(value) ? value : undefined;
}

function manifestOf(value: Record<string, unknown>): Manifest {
  const pathConditions = exportsOf(value['exports']);
  return {
    name: optionalString(value['name']),
    category: optionalString(value['category']),
    language: optionalString(value['language']),
    platforms: value['platforms'],
    game: optionalString(value['game']),
    gameRegistry: optionalBoolean(value['gameRegistry']),
    gamePlugins: optionalBoolean(value['gamePlugins']),
    gameApi: stringListOf(value['gameApi']),
    dependencies: stringMapOf(value['dependencies']),
    devDependencies: stringMapOf(value['devDependencies']),
    ...(pathConditions === undefined ? {} : { exports: pathConditions }),
  };
}

export function readManifest(file: string): Manifest | undefined {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  return isRecord(parsed) ? manifestOf(parsed) : undefined;
}

function isCategory(value: string | undefined): value is Category {
  return CATEGORIES.some((category) => category === value);
}

export function categoryOf(manifest: Manifest): Category | undefined {
  const declared = manifest.category;
  return isCategory(declared) ? declared : undefined;
}

export function compact(lines: readonly (string | undefined)[]): string[] {
  return lines.filter((line): line is string => line !== undefined);
}

export type ModuleFile = { readonly path: string; readonly text: string };
