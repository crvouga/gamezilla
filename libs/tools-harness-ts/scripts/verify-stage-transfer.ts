// @io-wall-ok filesystem process environment
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { verifyPlanOf } from './verify-plan-json';
import { restorePlan } from './verify-plan-transfer';
import { requiredTasks } from './verify-stage-cache';

const ROOT = join(import.meta.dirname, '../../..');
if (import.meta.main) {
  restorePlan(
    readFileSync(join(ROOT, '.cache/verify-ci/plan.payload'), 'utf8')
  );
  const plan = verifyPlanOf(
    JSON.parse(readFileSync(join(ROOT, '.cache/verify-ci/plan.json'), 'utf8'))
  );
  const shard = present(
    plan.shards[Number(process.env['VERIFY_SHARD'])],
    "plan.shards[Number(process.env['VERIFY_SHARD'])]"
  );
  const own = new Set(shard.tasks.map((task) => task.taskId));
  if (requiredTasks(plan, shard.tasks).some((task) => !own.has(task.taskId))) {
    const prerequisite = present(
      plan.shards.find((task) => task.stage === 'prerequisites'),
      "plan.shards.find( (task) => task.stage === 'prerequisites' )"
    );
    execFileSync(
      'bun',
      [
        'run',
        'libs/tools-harness-ts/scripts/verify-artifact-download.ts',
        `verify-evidence-${prerequisite.index}`,
        join(ROOT, '.cache/verify-ci/transfers'),
        'prerequisites',
      ],
      { cwd: ROOT, stdio: 'inherit' }
    );
  }
}
