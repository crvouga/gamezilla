import { join } from 'node:path';

export function nodeDirname(): string | null {
  return typeof __dirname !== 'undefined' ? __dirname : null;
}

export function joinFromModuleDir(
  ...segments: readonly string[]
): string | null {
  const dir = nodeDirname();
  if (dir === null) return null;
  return join(dir, ...segments);
}

export function requireNodeDirname(label: string): string {
  const dir = nodeDirname();
  if (dir === null) {
    throw new Error(
      `${label}: Node __dirname required (not available in browser)`
    );
  }
  return dir;
}
