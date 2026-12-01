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

function workspaceEntries(root: string): Map<string, WorkspaceEntry> {
  const entries = new Map<string, WorkspaceEntry>();
  for (const tier of ['apps', 'libs', 'pkgs']) {
    for (const name of readdirSync(join(root, tier))) {
      const path = join(root, tier, name, 'package.json');
      if (!existsSync(path)) continue;
      const manifest = JSON.parse(readFileSync(path, 'utf8')) as Manifest;
      if (manifest.name !== undefined)
        entries.set(manifest.name, {
          dir: `${tier}/${name}`,
          exports: manifest.exports,
          wallModules: manifest.wallModules,
        });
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
