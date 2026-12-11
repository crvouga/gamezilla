import { isDeepStrictEqual } from 'node:util';
import { capture } from '@pkgs/os-server-ts/command';
import { jsonObject } from './json-shape';

export function workspaceLockChanges(
  before: string,
  after: string
): string[] | null {
  try {
    const base = jsonObject(Bun.JSONC.parse(before), 'base lock');
    const head = jsonObject(Bun.JSONC.parse(after), 'head lock');
    if (base['lockfileVersion'] !== 2 || head['lockfileVersion'] !== 2)
      return null;
    const { workspaces: bw, packages: bp, ...baseRest } = base;
    const { workspaces: hw, packages: hp, ...headRest } = head;
    if (!isDeepStrictEqual(baseRest, headRest)) return null;
    const oldWorkspaces = jsonObject(bw, 'base workspaces');
    const newWorkspaces = jsonObject(hw, 'head workspaces');
    if (!isDeepStrictEqual(oldWorkspaces[''], newWorkspaces[''])) return null;
    if (Object.keys(oldWorkspaces).some((path) => !(path in newWorkspaces)))
      return null;
    const changed = Object.keys(newWorkspaces).filter(
      (path) => !isDeepStrictEqual(oldWorkspaces[path], newWorkspaces[path])
    );
    if (changed.some((path) => !/^(apps|libs|pkgs)\/[^/]+$/.test(path)))
      return null;
    const oldPackages = jsonObject(bp, 'base packages');
    const newPackages = jsonObject(hp, 'head packages');
    if (
      !Object.entries(oldPackages).every(([name, entry]) =>
        isDeepStrictEqual(entry, newPackages[name])
      )
    )
      return null;
    const added = Object.keys(newPackages).filter(
      (name) => !(name in oldPackages)
    );
    if (
      !added.every((name) =>
        changed.some((path) => {
          const workspace = jsonObject(newWorkspaces[path], 'workspace');
          return (
            workspace['name'] === name &&
            isDeepStrictEqual(newPackages[name], [`${name}@workspace:${path}`])
          );
        })
      )
    )
      return null;
    return changed;
  } catch {
    return null;
  }
}

export function lockScope(
  base: string,
  head: string,
  cwd: string
): string[] | null {
  const before = capture('git', ['show', `${base}:bun.lock`], { cwd });
  const after = capture('git', ['show', `${head}:bun.lock`], { cwd });
  if (before.status !== 0 || after.status !== 0) return null;
  return workspaceLockChanges(before.stdout, after.stdout);
}
