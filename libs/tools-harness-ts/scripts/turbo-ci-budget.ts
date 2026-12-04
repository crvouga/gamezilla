// @io-wall-ok process
import {
  findBudgetOverruns,
  formatBudgetOverruns,
  readLatestRunSummary,
  slowestExecuted,
} from './verify-budget';

export function finalExitCode(args: {
  readonly status: number;
  readonly slowRunner: boolean;
  readonly ran: boolean;
  readonly root: string;
}): number {
  const budget = args.ran ? enforceTaskBudgets(args.root, args.slowRunner) : 0;
  if (args.status !== 0) return args.status;
  return budget;
}

function enforceTaskBudgets(root: string, slowRunner: boolean): number {
  const summary = readLatestRunSummary(root);
  if (summary === null) {
    console.warn(
      'turbo-ci-run: no turbo run summary found; per-task budgets not verified.'
    );
    return 0;
  }
  const slowest = slowestExecuted(summary, 10);
  if (slowest.length > 0) {
    process.stdout.write('turbo-ci-run: slowest tasks that ran\n');
    for (const row of slowest) {
      process.stdout.write(
        `  ${String(row.seconds).padStart(5)}s  ${row.taskId}\n`
      );
    }
  }
  const overruns = findBudgetOverruns(summary, slowRunner);
  if (overruns.length === 0) return 0;
  console.error(formatBudgetOverruns(overruns));
  return 1;
}
