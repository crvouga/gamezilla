// @io-wall-ok process
import {
  admitPrMisses,
  type Change,
  describePrSelection,
  packageDirectories,
  selectPrTasks,
} from './pr-selection';
import { captureTurboDryRun } from './turbo-dry-run';
import {
  dryRunPlan,
  localCacheFlag,
  planFromDryRun,
  planFromTasks,
  type RunPlan,
  readsRemoteCache,
  resolveRemoteHits,
  wallArtifactQuery,
} from './turbo-preflight';
import { readTaskCosts } from './verify-task-costs';

export type PlanRequest = {
  readonly runArgs: readonly string[];
  readonly cache: string;
  readonly env: NodeJS.ProcessEnv;
  readonly changes: readonly Change[] | undefined;
  readonly root: string;
  readonly concurrency: number;
};

const LISTED_MISSES = 25;

export async function planOrNull(
  request: PlanRequest
): Promise<RunPlan | null> {
  const { runArgs, cache, changes } = request;
  const flags = runArgs.filter((arg) => arg.startsWith('-'));
  if (flags.some((flag) => !flag.startsWith('--filter='))) return null;
  const local = localCacheFlag(cache);
  const askRemote = local !== null && readsRemoteCache(cache);
  const dryRunArgs = [
    ...runArgs,
    `--cache=${local ?? cache}`,
    '--framework-inference=false',
  ];
  let plan: RunPlan;
  try {
    plan = await computePlan(dryRunArgs, askRemote, request);
  } catch (error) {
    if (changes !== undefined) throw error;
    console.warn(
      `turbo-ci-run: dry run failed (${String(error)}); running unplanned.`
    );
    return null;
  }
  logPlan(plan);
  return plan;
}

async function computePlan(
  dryRunArgs: readonly string[],
  askRemote: boolean,
  request: PlanRequest
): Promise<RunPlan> {
  const { env, changes, root, concurrency } = request;
  let plan =
    changes === undefined
      ? dryRunPlan(dryRunArgs, root, env)
      : pullRequestPlan(dryRunArgs, env, changes, root);
  if (askRemote && plan.toExecute.length > 0)
    plan = await resolveRemoteHits(plan, wallArtifactQuery(env));
  if (changes === undefined) return plan;
  return admitChanges(plan, changes, concurrency);
}

function admitChanges(
  plan: RunPlan,
  changes: readonly Change[],
  concurrency: number
): RunPlan {
  const admitted = admitPrMisses(
    plan.toExecute,
    changes,
    readTaskCosts(),
    concurrency
  );
  const deferred = plan.toExecute.filter((task) => !admitted.has(task.taskId));
  for (const task of deferred)
    process.stdout.write(
      `  deferred  ${task.taskId} (outside PR compute budget)\n`
    );
  return planFromTasks(
    plan.tasks.filter((task) => task.hit || admitted.has(task.taskId))
  );
}

function logPlan(plan: RunPlan): void {
  const cached = plan.tasks.length - plan.toExecute.length;
  process.stdout.write(
    `turbo-ci-run: ${String(plan.tasks.length)} tasks — ${String(cached)} cached, ` +
      `${String(plan.toExecute.length)} to execute\n`
  );
  for (const task of plan.toExecute.slice(0, LISTED_MISSES)) {
    process.stdout.write(`  miss  ${task.taskId}\n`);
  }
  if (plan.toExecute.length > LISTED_MISSES) {
    process.stdout.write(
      `  … and ${String(plan.toExecute.length - LISTED_MISSES)} more\n`
    );
  }
  if (plan.toExecute.length === 0) {
    process.stdout.write(
      'turbo-ci-run: every task is a cache hit (a cached result is a passed ' +
        'result for these exact inputs); nothing to run.\n'
    );
  }
}

function pullRequestPlan(
  dryRunArgs: readonly string[],
  env: NodeJS.ProcessEnv,
  changes: readonly Change[],
  root: string
): RunPlan {
  const dryRun = captureTurboDryRun(
    dryRunArgs,
    root,
    env,
    changes.map((change) => change.path)
  );
  const selection = selectPrTasks(dryRun, changes, {
    packages: packageDirectories(root),
    costs: readTaskCosts(),
  });
  for (const line of describePrSelection(selection, changes))
    process.stdout.write(`${line}\n`);
  return planFromDryRun({ ...dryRun, tasks: selection.tasks });
}
