// @io-wall-ok filesystem process
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { verifyPlanOf } from './verify-plan-json';
import { restorePlan } from './verify-plan-transfer';
import { runShard } from './verify-shard-run';
import { executes } from './verify-shards';

const ROOT = join(import.meta.dirname, '../../..');
const DIRECTORY = join(ROOT, '.cache/verify-ci');

async function runConsumers(): Promise<number> {
  restorePlan(readFileSync(join(DIRECTORY, 'plan.payload'), 'utf8'));
  const plan = verifyPlanOf(
    JSON.parse(readFileSync(join(DIRECTORY, 'plan.json'), 'utf8'))
  );
  const consumers = present(
    plan.shards.find((shard) => shard.stage === 'consumers'),
    "plan.shards.find((shard) => shard.stage === 'consumers')"
  );
  if (!executes(consumers)) {
    process.stdout.write('consumers: nothing to execute\n');
    return 0;
  }
  execFileSync(
    'bun',
    [
      'run',
      'libs/tools-harness-ts/scripts/verify-artifact-download.ts',
      'verify-evidence-',
      join(DIRECTORY, 'transfers'),
      'consumers',
    ],
    { cwd: ROOT, stdio: 'inherit' }
  );
  return runShard(consumers.index);
}

if (import.meta.main) process.exit(await runConsumers());
