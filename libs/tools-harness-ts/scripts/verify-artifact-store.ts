// @io-wall-ok filesystem environment
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
} from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { renameReplacing } from '@pkgs/fs-server-ts/rename-replacing';
import { jsonField } from './json-fields';
import { findBudgetOverruns, type RunSummary } from './verify-budget';

function passedWithinBudget(
  task: unknown,
  overBudget: ReadonlySet<string>
): boolean {
  const taskId = jsonField(task, 'taskId');
  if (typeof taskId === 'string' && overBudget.has(taskId)) return false;
  const exitCode = jsonField(jsonField(task, 'execution'), 'exitCode');
  if (exitCode === 0) return true;
  return (
    exitCode === undefined &&
    jsonField(jsonField(task, 'cache'), 'status') === 'HIT'
  );
}

function artifacts(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter(
    (file) =>
      /^[a-f0-9]+\.tar\.zst$/.test(file) &&
      existsSync(join(directory, file.replace('.tar.zst', '-meta.json')))
  );
}

export function restoreVerifyArtifacts(store: string, cache: string): void {
  mkdirSync(cache, { recursive: true });
  for (const archive of artifacts(store)) {
    for (const name of [archive, archive.replace('.tar.zst', '-meta.json')])
      copyFileSync(
        join(store, name),
        join(cache, name),
        constants.COPYFILE_FICLONE
      );
  }
}

export function publishVerifyArtifacts(
  cache: string,
  store: string,
  summary: RunSummary | null,
  env: NodeJS.ProcessEnv = process.env
): void {
  const overBudget = new Set(
    findBudgetOverruns(summary ?? {}, false, env).map((task) => task.taskId)
  );
  const passed = new Set(
    (summary?.tasks ?? [])
      .filter((task) => passedWithinBudget(task, overBudget))
      .map((task) => jsonField(task, 'hash'))
  );
  mkdirSync(store, { recursive: true });
  const temporary = mkdtempSync(join(store, '.pending-'));
  try {
    for (const archive of artifacts(cache)) {
      if (!passed.has(archive.replace('.tar.zst', ''))) continue;
      const metadata = archive.replace('.tar.zst', '-meta.json');
      if (existsSync(join(store, archive)) && existsSync(join(store, metadata)))
        continue;
      for (const name of [archive, metadata])
        copyFileSync(
          join(cache, name),
          join(temporary, name),
          constants.COPYFILE_FICLONE
        );
      renameReplacing(join(temporary, archive), join(store, archive));
      renameReplacing(join(temporary, metadata), join(store, metadata));
    }
  } finally {
    removeTree(temporary, { whenLocked: 'leave' });
  }
}
