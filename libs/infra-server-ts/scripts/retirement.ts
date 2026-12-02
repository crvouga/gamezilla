// @io-wall-ok filesystem process environment
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePlanJson } from '@libs/infra-server-ts/plan-json';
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
import { writeLine } from './stdout-line';
import { conftest, fail, spawnTool, tofu, tofuInit } from './tofu-process';

export function stackRetirementSources(
  paths: TofuPaths,
  target: Target
): readonly string[] {
  const dir = stackDir(paths, target.stack);
  return readdirSync(dir)
    .filter((file) => RETIREMENT_FILE.test(file))
    .map((file) => readFileSync(join(dir, file), 'utf8'));
}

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
  const plan = parsePlanJson(shown.stdout, 'retirement: plan');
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
  writeLine(`[infra] ${target.stack}: retirements applied`);
  return 'retired';
}
