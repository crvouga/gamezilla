// @io-wall-ok filesystem
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PathConditions } from 'resolve-pkg-maps';
import { dependencyViolations } from './determinism-dependencies';
import {
  importedWallCapabilities,
  type WorkspaceEntry,
} from './determinism-imports';
import {
  determinismViolations,
  type ExternalDeclaration,
  fileKind,
  isPolicedSource,
} from './determinism-policy';
import { nondeterministicSqlLiterals } from './determinism-sql';

type JsonObject = Readonly<Record<string, unknown>>;

function jsonObject(value: unknown, what: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new TypeError(`${what} must be a JSON object`);
  return Object.fromEntries(Object.entries(value));
}

function requiredString(value: unknown, what: string): string {
  if (typeof value === 'string') return value;
  throw new TypeError(`${what} must be a string`);
}

function stringRecord(
  value: unknown,
  what: string
): Readonly<Record<string, string>> {
  const entries = Object.entries(jsonObject(value, what));
  if (
    entries.every(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
    return Object.fromEntries(entries);
  throw new TypeError(`${what} must map names to strings`);
}

type Manifest = {
  readonly name?: string;
  readonly category?: string;
  readonly exports?: PathConditions | null;
  readonly wallModules?: Readonly<Record<string, string>>;
  readonly externalDeclarations?: Readonly<Record<string, ExternalDeclaration>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
};

const MAX_EXPORT_NODES = 100_000;

function exportChildren(node: unknown): readonly unknown[] | undefined {
  if (node === null || typeof node === 'string') return [];
  if (Array.isArray(node)) return node;
  if (typeof node === 'object' && node !== null) return Object.values(node);
  return undefined;
}

function isExportsField(value: unknown): value is PathConditions | null {
  const pending: unknown[] = [value];
  for (let visits = 0; visits < MAX_EXPORT_NODES; visits++) {
    if (pending.length === 0) return true;
    const children = exportChildren(pending.pop());
    if (children === undefined) return false;
    pending.push(...children);
  }
  return pending.length === 0;
}

function workspaceEntry(
  tier: string,
  name: string,
  path: string,
  manifest: JsonObject
): WorkspaceEntry {
  const exportsField = manifest['exports'];
  const wallModules = manifest['wallModules'];
  return {
    dir: `${tier}/${name}`,
    exports: isExportsField(exportsField) ? exportsField : undefined,
    wallModules:
      wallModules === undefined
        ? undefined
        : stringRecord(wallModules, `${path} wallModules`),
  };
}

function workspaceEntries(root: string): Map<string, WorkspaceEntry> {
  const entries = new Map<string, WorkspaceEntry>();
  for (const tier of ['apps', 'libs', 'pkgs']) {
    for (const name of readdirSync(join(root, tier))) {
      const path = join(root, tier, name, 'package.json');
      if (!existsSync(path)) continue;
      const manifest = jsonObject(JSON.parse(readFileSync(path, 'utf8')), path);
      const packageName = manifest['name'];
      if (packageName !== undefined)
        entries.set(
          requiredString(packageName, `${path} name`),
          workspaceEntry(tier, name, path, manifest)
        );
    }
  }
  return entries;
}

function readRepoFile(root: string, repoPath: string): string | undefined {
  try {
    return readFileSync(join(root, repoPath), 'utf8');
  } catch {
    return undefined;
  }
}

export function determinismLintViolations(options: {
  readonly root: string;
  readonly pkg: string;
  readonly manifest: Manifest;
  readonly files: readonly { readonly path: string; readonly text: string }[];
}): readonly string[] {
  const { root, pkg, manifest } = options;
  const sources = options.files.filter((file) => isPolicedSource(file.path));
  const sql = sources
    .filter((file) => fileKind(file.path) === 'production')
    .flatMap((file) => nondeterministicSqlLiterals(file.path, file.text))
    .map(
      (found) =>
        `${found.path}:${found.line}: SQL uses ${found.kind} — the database may not mint application-owned time, ids or randomness; bind the value from env.now() / createId as a parameter.`
    );
  return [
    ...dependencyViolations(pkg, manifest),
    ...sql,
    ...determinismViolations({
      category: manifest.category,
      wallModules: manifest.wallModules ?? {},
      externalDeclarations: manifest.externalDeclarations ?? {},
      files: sources,
      importedCapabilities: importedWallCapabilities({
        pkgDir: pkg,
        workspace: workspaceEntries(root),
        read: (repoPath) => readRepoFile(root, repoPath),
      }),
    }),
  ];
}
