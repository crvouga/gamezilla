// @io-wall-ok environment
import { parsePlanJson } from '@libs/infra-server-ts/plan-json';
import type { GrafanaRestore } from '@libs/infra-shared-ts/grafana-restore';
import {
  grafanaRestoreAccountArgs,
  grafanaRestoreAccountDenials,
  grafanaRestoreCredentialArgs,
  grafanaRestoreCredentialDenials,
  grafanaRestoreEnv,
  grafanaUntaintArgs,
} from '@libs/infra-shared-ts/grafana-restore';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { evaluatePlanPolicy } from '@libs/infra-shared-ts/plan-policy';
import { redactInfraOutput } from '@libs/infra-shared-ts/redact-output';
import type { Target, TofuPaths } from '@libs/infra-shared-ts/tofu-command';
import { applyArgs, showArgs } from '@libs/infra-shared-ts/tofu-command';
import { backupState } from './state-backup';
import { writeLine } from './stdout-line';
import { conftest, fail, spawnTool, tofu } from './tofu-process';

export async function restoreGrafana(input: {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  policyDir: string;
  lock: boolean;
  restore: GrafanaRestore;
}): Promise<Record<string, string>> {
  const { paths, target, restore } = input;
  if (restore.untaint.length > 0) {
    writeLine(
      `[infra] Grafana created views it could not read back; keeping them: ${restore.untaint.join(', ')}`
    );
    await backupState({ target, env: input.env });
    for (const address of restore.untaint)
      if (tofu(grafanaUntaintArgs(paths, target, address), input.env) !== 0)
        fail(`Grafana restore: untaint ${address} failed`);
  }
  if (restore.credential) await mintManagementCredential(input);
  if (restore.account) await adoptKeptGrafanaAccount(input);
  if (restore.adopt.length === 0) return input.env;
  writeLine(
    `[infra] Grafana views missing from state: adopting any Grafana kept (${String(restore.adopt.length)})`
  );
  return grafanaRestoreEnv(input.env, 'views', restore.adopt);
}

type PassInput = {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  policyDir: string;
  lock: boolean;
};

async function mintManagementCredential(input: PassInput): Promise<void> {
  writeLine(
    '[infra] Grafana management credential missing from state: adopting its policy and minting a token'
  );
  await applyPass(input, {
    label: 'credential',
    env: input.env,
    args: grafanaRestoreCredentialArgs(input.paths, input.target, {
      lock: input.lock,
    }),
    denials: grafanaRestoreCredentialDenials,
  });
}

async function applyPass(
  input: PassInput,
  pass: {
    label: string;
    env: Record<string, string>;
    args: readonly string[];
    denials: (plan: PlanJson) => readonly string[];
  }
): Promise<void> {
  const { paths, target } = input;
  const { env, label } = pass;
  const planned = spawnTool('tofu', pass.args, { env, capture: true });
  writeLine(
    redactInfraOutput(`${planned.stdout}${planned.stderr}`, {
      ...process.env,
      ...env,
    })
  );
  if (![0, 2].includes(planned.status))
    fail(`Grafana restore: ${label} plan failed`);
  const shown = spawnTool('tofu', showArgs(paths, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0) fail('Grafana restore: tofu show failed');
  const plan = parsePlanJson(shown.stdout, `Grafana restore: ${label} plan`);
  const denials = [
    ...pass.denials(plan),
    ...evaluatePlanPolicy(plan, input.policyDir, conftest).denials,
  ];
  if (denials.length > 0) fail(denials.join('\n'));
  await backupState({ target, env });
  if (tofu(applyArgs(paths, target), env) !== 0)
    fail(`Grafana restore: ${label} apply failed`);
}

async function adoptKeptGrafanaAccount(input: PassInput): Promise<void> {
  writeLine(
    '[infra] Grafana views account missing from state: adopting the one Grafana kept, or creating it'
  );
  await applyPass(input, {
    label: 'account',
    env: grafanaRestoreEnv(input.env, 'account'),
    args: grafanaRestoreAccountArgs(input.paths, input.target, {
      lock: input.lock,
    }),
    denials: grafanaRestoreAccountDenials,
  });
}
