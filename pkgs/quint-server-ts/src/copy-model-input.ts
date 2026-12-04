// @io-wall-ok filesystem
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { quintImportPaths } from '@pkgs/quint-shared-ts/imports';

export function rootlessPath(path: string): string {
  return path.replace(/^[A-Za-z]:/, '').replace(/^[/\\]+/, '');
}

function writeCopy(root: string, path: string, content: string): void {
  const target = join(root, rootlessPath(path));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function existingDependencies(source: string, path: string): string[] {
  return quintImportPaths(source)
    .map((from) =>
      resolve(dirname(path), from.endsWith('.qnt') ? from : `${from}.qnt`)
    )
    .filter((dependency) => existsSync(dependency));
}

export function copyModelInput(
  specPath: string,
  root: string,
  transform: (source: string, path: string) => string
): string {
  const absolute = resolve(specPath);
  const visited = new Set<string>();
  const pending = [absolute];
  for (const path of pending) {
    if (visited.has(path)) continue;
    visited.add(path);
    const source = readFileSync(path, 'utf8');
    writeCopy(root, path, transform(source, path));
    pending.push(...existingDependencies(source, path));
  }
  return join(root, rootlessPath(absolute));
}
