// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { P10_SOURCE_FILE, type P10Source } from './p10-lint';

export const P10_REPO_ROOT = resolve(import.meta.dir, '../../..');

export function thirdPartyPrefixes(root: string): readonly string[] {
  const path = join(root, 'skills-lock.json');
  if (!existsSync(path)) return [];
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const skills =
    typeof parsed === 'object' && parsed !== null && 'skills' in parsed
      ? parsed.skills
      : undefined;
  if (typeof skills !== 'object' || skills === null) return [];
  return Object.keys(skills).map((name) => `.agents/skills/${name}/`);
}

export function trackedPaths(root: string): readonly string[] {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  return listed.stdout
    .split('\0')
    .filter((path) => path.length > 0 && existsSync(join(root, path)));
}

export function readP10Sources(root: string): readonly P10Source[] {
  return trackedPaths(root)
    .filter((path) => P10_SOURCE_FILE.test(path))
    .map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
}
