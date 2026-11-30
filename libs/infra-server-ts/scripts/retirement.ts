// @io-wall-ok — OpenTofu CLI composition for a state-only retirement.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { evaluatePlanPolicy } from '@libs/infra-shared-ts/plan-policy';
import { redactInfraOutput } from '@libs/infra-shared-ts/redact-output';
import {
  hasRetirement,
  RETIREMENT_FILE,
  retiredAddresses,
  retirementDenials,
  retirementPlanArgs,
} from '@libs/infra-shared-ts/retirement';
import type { Target, TofuPaths } from '@libs/infra-shared-ts/tofu-command';
import {
  applyArgs,
  initArgs,
  showArgs,
  stackDir,
} from '@libs/infra-shared-ts/tofu-command';
import { backupState } from './state-backup';
import { conftest, fail, spawnTool, tofu, tofuInit } from './tofu-process';

/** The sources of the stack's `retired-*.tf` files. */
export function stackRetirementSources(
  paths: TofuPaths,
  target: Target
): readonly string[] {
  const dir = stackDir(paths, target.stack);
  return readdirSync(dir)
    .filter((file) => RETIREMENT_FILE.test(file))
    .map((file) => readFileSync(join(dir, file), 'utf8'));
}

/**
 * Applies the stack's retirements (`retired-*.tf`) before its ordinary plan,
 * which would refresh, and fail on, objects whose provider no longer answers.
 * Returns `pending` when a plan or drift found retirements it may not apply:
 * the ordinary plan cannot run until they are.
 */
export async function applyRetirements(input: {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  policyDir: string;
  apply: boolean;
}): Promise<'retired' | 'pending'> {
  const { paths, target, env } = input;
  const addresses = retiredAddresses(stackRetirementSources(paths, target));
  if (addresses.length === 0) return 'retired';
  if ((await tofuInit(initArgs(paths, target), env)) !== 0)
    fail('retirement: tofu init failed');
  const planned = spawnTool(
    'tofu',
    retirementPlanArgs(paths, target, addresses, { lock: input.apply }),
    { env, capture: true }
  );
  if (![0, 2].includes(planned.status))
    fail(`retirement: plan failed: ${planned.stderr}`);
  if (planned.status === 0) return 'retired';
  const shown = spawnTool('tofu', showArgs(paths, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0) fail('retirement: tofu show failed');
  const plan = JSON.parse(shown.stdout) as PlanJson;
  if (!hasRetirement(plan)) return 'retired';
  const denials = [
    ...retirementDenials(plan),
    ...evaluatePlanPolicy(plan, input.policyDir, conftest).denials,
  ];
  if (denials.length > 0) fail(denials.join('\n'));
  process.stdout.write(
    redactInfraOutput(planned.stdout, { ...process.env, ...env })
  );
  if (!input.apply) return 'pending';
  await backupState({ target, env });
  if (tofu(applyArgs(paths, target), env) !== 0)
    fail('retirement: apply failed');
  console.log(`[infra] ${target.stack}: retirements applied`);
  return 'retired';
}
