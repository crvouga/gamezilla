// @io-wall-ok process
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { captureTurboDryRun } from './turbo-dry-run';
import { planFromDryRun } from './turbo-preflight';
import {
  BATCH_ENV,
  BATCH_ID,
  batchMembers,
  configureBatches,
  unitAssignments,
} from './unit-batch';
import type { VerifyTask } from './verify-shards';

export function assignedTests(ids: readonly string[], env: NodeJS.ProcessEnv) {
  const members = new Map<string, string>();
  for (const id of ids) {
    if (!id.startsWith(BATCH_ID)) continue;
    const slot = id.slice(BATCH_ID.length);
    for (const item of batchMembers(
      present(env[BATCH_ENV + slot], 'batch assignment')
    )) {
      const key = '@' + item.directory + '#test';
      if (members.has(key)) throw new Error('Duplicate test assignment ' + key);
      members.set(key, item.hash);
    }
  }
  return members;
}

export function groupedVerifyTasks(
  tasks: VerifyTask[],
  env: NodeJS.ProcessEnv
) {
  const { ids, slots } = unitAssignments(tasks);
  if (!slots.length) return { tasks, slots };
  const names = configureBatches(slots, env);
  const raw = captureTurboDryRun(
    ['run', ...names, '--framework-inference=false', '--cache=local:rw'],
    join(import.meta.dirname, '../../..'),
    env
  );
  const definitions = new Map(raw.tasks.map((task) => [task.taskId, task]));
  const byId = new Map(tasks.map((task) => [task.taskId, task]));
  const grouped: VerifyTask[] = planFromDryRun(raw).tasks.map((task) => {
    const definition = present(
      definitions.get(task.taskId),
      'batch definition'
    );
    const members = assignedTests([task.taskId], env);
    const seconds = [...members.keys()].reduce(
      (sum, id) => sum + present(byId.get(id), id).seconds,
      0
    );
    return {
      ...task,
      ...(env['VERIFY_CACHE_MODE'] === 'cold'
        ? { hit: false, source: null }
        : {}),
      seconds,
      durationSource: 'family',
      command: definition.command,
      directory: present(definition.directory, 'batch directory'),
    };
  });
  if (
    grouped.length !== names.length ||
    names.some((name) => !definitions.has(name))
  )
    throw new Error('Incomplete unit batch plan');
  process.stdout.write(
    'Shared Bun workers for ' +
      ids.size +
      ' unit suites across ' +
      slots.length +
      ' Turbo tasks\n'
  );
  return {
    tasks: [...tasks.filter((task) => !ids.has(task.taskId)), ...grouped],
    slots,
  };
}
