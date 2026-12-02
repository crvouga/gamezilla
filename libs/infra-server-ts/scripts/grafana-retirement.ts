import { parsePlanJson } from '@libs/infra-server-ts/plan-json';
import {
  grafanaRetirementArgs,
  grafanaRetirementDenials,
  hasGrafanaRetirement,
} from '@libs/infra-shared-ts/grafana-retirement';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { evaluatePlanPolicy } from '@libs/infra-shared-ts/plan-policy';
import type { Target, TofuPaths } from '@libs/infra-shared-ts/tofu-command';
import {
  applyArgs,
  initArgs,
  showArgs,
} from '@libs/infra-shared-ts/tofu-command';
import { backupState } from './state-backup';
import { writeLine } from './stdout-line';
import { conftest, fail, spawnTool, tofu, tofuInit } from './tofu-process';

export async function planGrafanaScope(input: {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  lock: boolean;
}): Promise<PlanJson> {
  const { paths, target, env } = input;
  if ((await tofuInit(initArgs(paths, target), env)) !== 0)
    fail('Grafana scope: tofu init failed');
  const planned = spawnTool(
    'tofu',
    grafanaRetirementArgs(paths, target, { lock: input.lock }),
    {
      env,
      capture: true,
    }
  );
  if (![0, 2].includes(planned.status))
    fail(`Grafana scope: plan failed: ${planned.stderr}`);
  const shown = spawnTool('tofu', showArgs(paths, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0) fail('Grafana scope: tofu show failed');
  return parsePlanJson(shown.stdout, 'Grafana scope: plan');
}

export async function retireArchivedGrafana(input: {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  policyDir: string;
  preview: boolean;
  plan: PlanJson;
}): Promise<boolean> {
  const { paths, target, env, plan } = input;
  if (!hasGrafanaRetirement(plan)) return false;
  const denials = [
    ...grafanaRetirementDenials(plan),
    ...evaluatePlanPolicy(plan, input.policyDir, conftest).denials,
  ];
  if (denials.length > 0) fail(denials.join('\n'));
  writeLine(
    '[infra] archived Grafana: state-only retirement; remote objects preserved'
  );
  if (input.preview) {
    writeLine(
      '[infra] preview: fully refreshed foundation plan follows retirement on apply'
    );
    return true;
  }
  await backupState({ target, env });
  if (tofu(applyArgs(paths, target), env) !== 0)
    fail('Grafana retirement: apply failed');
  return false;
}
