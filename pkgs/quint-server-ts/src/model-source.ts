// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { quintImportPaths } from '@pkgs/quint-shared-ts/imports';

export function quintModuleName(specPath: string): string {
  return basename(specPath, '.qnt').replaceAll('-', '_');
}

function quintVersion(manifestText: string): string {
  const manifest: unknown = JSON.parse(manifestText);
  if (
    typeof manifest === 'object' &&
    manifest !== null &&
    'version' in manifest &&
    typeof manifest.version === 'string'
  )
    return manifest.version;
  throw new Error('@informalsystems/quint/package.json has no string version');
}

export function modelSourceKey(specPath: string): string {
  const files = new Map<string, string>();
  const pending = [specPath];
  for (const path of pending) {
    if (files.has(path)) continue;
    const source = readFileSync(path, 'utf8');
    files.set(path, source);
    for (const from of quintImportPaths(source)) {
      const imported = resolve(dirname(path), from);
      pending.push(imported.endsWith('.qnt') ? imported : `${imported}.qnt`);
    }
  }
  const manifestText = readFileSync(
    Bun.resolveSync('@informalsystems/quint/package.json', import.meta.dir),
    'utf8'
  );
  return JSON.stringify({
    format: 2,
    quint: quintVersion(manifestText),
    bun: Bun.version,
    files: [...files]
      .map(([path, source]) => [
        slashPath(relative(dirname(specPath), path)),
        source,
      ])
      .sort(([a], [b]) =>
        present(a, 'a') < present(b, 'b')
          ? -1
          : present(a, 'a') > present(b, 'b')
            ? 1
            : 0
      ),
  });
}
