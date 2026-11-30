// @io-wall-ok — OpenTofu CLI composition for a state-only forget.
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { evaluatePlanPolicy } from '@libs/infra-shared-ts/plan-policy';
import {
  hasRetiredRemoteForget,
  retiredRemoteArgs,
  retiredRemoteDenials,
} from '@libs/infra-shared-ts/retired-remote';
import type { Target, TofuPaths } from '@libs/infra-shared-ts/tofu-command';
import {
  applyArgs,
  initArgs,
  showArgs,
} from '@libs/infra-shared-ts/tofu-command';
import { backupState } from './state-backup';
import { conftest, fail, spawnTool, tofu, tofuInit } from './tofu-process';

/**
 * Forgets foundation state for remote objects another stack already deleted,
 * without refreshing them. Runs before every fully refreshed foundation plan.
 * Returns true when a forget is pending and was not applied (preview/drift):
 * the full plan cannot be read until it is.
 */
export async function forgetRetiredRemotes(input: {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  policyDir: string;
  /** false for read-only preview/drift so a killed runner cannot abandon state. */
  lock: boolean;
  preview: boolean;
}): Promise<boolean> {
  const { paths, target, env } = input;
  if ((await tofuInit(initArgs(paths, target), env)) !== 0)
    fail('retired remotes: tofu init failed');
  const planned = spawnTool(
    'tofu',
    retiredRemoteArgs(paths, target, { lock: input.lock }),
    { env, capture: true }
  );
  if (![0, 2].includes(planned.status))
    fail(`retired remotes: plan failed: ${planned.stderr}`);
  const shown = spawnTool('tofu', showArgs(paths, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0) fail('retired remotes: tofu show failed');
  const plan = JSON.parse(shown.stdout) as PlanJson;
  if (!hasRetiredRemoteForget(plan)) return false;
  const denials = [
    ...retiredRemoteDenials(plan),
    ...evaluatePlanPolicy(plan, input.policyDir, conftest).denials,
  ];
  if (denials.length > 0) fail(denials.join('\n'));
  console.log(
    '[infra] retired remotes: state-only forget; nothing remote is changed'
  );
  if (input.preview) {
    console.log(
      '[infra] preview: fully refreshed foundation plan follows the forget on apply'
    );
    return true;
  }
  await backupState({ target, env });
  if (tofu(applyArgs(paths, target), env) !== 0)
    fail('retired remotes: apply failed');
  return false;
}
