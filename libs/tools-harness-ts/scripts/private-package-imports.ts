import { posix } from 'node:path';
import { type PathConditions, resolveExports } from 'resolve-pkg-maps';
import { isProductionSource } from './production-source';
import { sourceImports } from './source-imports';

type File = { readonly path: string; readonly text: string };

export type WorkspaceExports = { readonly exports?: PathConditions | null };

function privateNamedImport(
  spec: string,
  workspace: ReadonlyMap<string, WorkspaceExports>
): boolean {
  const [scope, name, ...path] = spec.split('/');
  const manifest = workspace.get(`${scope}/${name}`);
  if (!manifest) return false;
  const exports = manifest.exports;
  if (
    exports == null ||
    path.some((part) => /^(?:\.{1,2}|node_modules)$/i.test(part))
  )
    return true;
  const subpath = path.join('/');
  return ![
    ['types', 'browser', 'import'],
    ['bun', 'node', 'import'],
    ['node', 'require'],
    [],
  ].some((conditions) => {
    try {
      return resolveExports(exports, subpath, conditions).length > 0;
    } catch {
      return false;
    }
  });
}

type ImportScan = {
  readonly dir: string;
  readonly workspace: ReadonlyMap<string, WorkspaceExports>;
  readonly legacy: readonly string[];
  readonly remaining: Set<string>;
  readonly named: Map<string, boolean>;
  readonly violations: Set<string>;
};

function isOwnScope(specifier: string, dir: string): boolean {
  return specifier === `@${dir}` || specifier.startsWith(`@${dir}/`);
}

function isPrivateImport(scan: ImportScan, specifier: string): boolean {
  if (!scan.named.has(specifier))
    scan.named.set(specifier, privateNamedImport(specifier, scan.workspace));
  return scan.named.get(specifier) === true;
}

function checkNamedImport(
  scan: ImportScan,
  file: File,
  specifier: string
): void {
  if (!specifier.startsWith('@') || isOwnScope(specifier, scan.dir)) return;
  if (!isPrivateImport(scan, specifier)) return;
  scan.violations.add(
    `${file.path}: ${specifier} is private; import a declared package export`
  );
}

function owningPackage(target: string): string {
  const installed = /(?:^|\/)node_modules\/@((?:apps|libs|pkgs)\/[^/]+)/.exec(
    target
  );
  return installed?.[1] ?? target.split('/').slice(0, 2).join('/');
}

function isLegacyEdge(scan: ImportScan, file: File, edge: string): boolean {
  return (
    scan.legacy.includes(edge) &&
    !(file.path.startsWith('src/') && isProductionSource(file.path))
  );
}

function checkRelativeImport(
  scan: ImportScan,
  file: File,
  specifier: string
): void {
  const target = posix.join(scan.dir, posix.dirname(file.path), specifier);
  const owner = owningPackage(target);
  if (owner === scan.dir || !scan.workspace.has(`@${owner}`)) return;
  const edge = `${file.path} -> ${target}`;
  if (isLegacyEdge(scan, file, edge)) {
    scan.remaining.delete(edge);
    return;
  }
  scan.violations.add(
    `${file.path}: ${specifier} reaches into @${owner}; import a declared package export`
  );
}

export function privatePackageImports(options: {
  readonly dir: string;
  readonly files: readonly File[];
  readonly workspace: ReadonlyMap<string, WorkspaceExports>;
  readonly legacy: readonly string[];
}): readonly string[] {
  const scan: ImportScan = {
    dir: options.dir,
    workspace: options.workspace,
    legacy: options.legacy,
    remaining: new Set(options.legacy),
    named: new Map<string, boolean>(),
    violations: new Set<string>(),
  };
  for (const file of options.files) {
    if (!/\.\.\/|@(?:apps|libs|pkgs)\/|\\/.test(file.text)) continue;
    for (const { specifier } of sourceImports(file.text, file.path)) {
      if (specifier.startsWith('.')) checkRelativeImport(scan, file, specifier);
      else checkNamedImport(scan, file, specifier);
    }
  }
  return [
    ...scan.violations,
    ...[...scan.remaining].map(
      (edge) => `remove stale legacy private import: ${edge}`
    ),
  ];
}
