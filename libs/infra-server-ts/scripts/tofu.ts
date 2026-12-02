#!/usr/bin/env bun
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { isPlanJson } from '@libs/infra-server-ts/plan-json';
import { tofuLayout } from '@libs/infra-server-ts/tofu-layout';
import { parseShape } from '@libs/infra-server-ts/wire-shape';
import {
  ALERTING_SCOPE,
  ALERTING_STAGES,
  type AlertingStage,
  alertingDeploymentDenials,
  alertingDeploymentEnvironment,
  alertingDeploymentPlanArgs,
  validateAlertingDeployment,
} from '@libs/infra-shared-ts/alerting-deployment';
import {
  ciIdentityRecoveryDenials,
  ciIdentityRecoveryEnvironment,
  ciIdentityRecoveryPlanArgs,
  validateCiIdentityRecovery,
} from '@libs/infra-shared-ts/ci-identity-recovery';
import { envFile } from '@libs/infra-shared-ts/envs';
import {
  grafanaRestore,
  needsGrafanaRestore,
} from '@libs/infra-shared-ts/grafana-restore';
import { releasePlanExclusions } from '@libs/infra-shared-ts/grafana-retirement';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { evaluatePlanPolicy } from '@libs/infra-shared-ts/plan-policy';
import {
  planReadFailed,
  providerFailureIsTransient,
  providerRetryWaitMs,
} from '@libs/infra-shared-ts/plan-retry';
import { redactInfraOutput } from '@libs/infra-shared-ts/redact-output';
import {
  repositoryPolicyDenials,
  repositoryPolicyEnvironment,
  repositoryPolicyPlanArgs,
  repositoryPolicyRetirementDenials,
  validateRepositoryPolicy,
} from '@libs/infra-shared-ts/repository-policy';
import { movedSources } from '@libs/infra-shared-ts/retirement';
import type { Stack, Target } from '@libs/infra-shared-ts/tofu-command';
import {
  applyArgs,
  GLOBAL_STACKS,
  initArgs,
  missingSecretsMessage,
  planArgs,
  STACKS,
  showArgs,
  stateBackendExists,
  tofuEnvironment,
} from '@libs/infra-shared-ts/tofu-command';
import { requireConfiguredIdentity } from '@libs/product-brand-shared-ts/identity-input';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { releaseAbandonedLock } from './abandoned-lock';
import {
  dropLocalBackend,
  hasUnmigratedLocalState,
  migrateToBucket,
  useLocalBackend,
} from './bootstrap-backend';
import { restoreGrafana } from './grafana-restore';
import { planGrafanaScope, retireArchivedGrafana } from './grafana-retirement';
import { resolveInfisicalToken } from './infisical-token';
import { infraOperation } from './infra-operation';
import { applyRetirements, stackRetirementSources } from './retirement';
import { backupState } from './state-backup';
// @io-wall-ok clock timers filesystem process environment
import { writeLine } from './stdout-line';
import { conftest, fail, spawnTool, tofuInit } from './tofu-process';
import { writeResolvedVarFiles } from './tofu-var-files';

type Command = 'plan' | 'apply' | 'drift';

const COMMANDS: readonly Command[] = ['plan', 'apply', 'drift'];

const PKG_DIR = join(import.meta.dirname, '..');
const { paths: PATHS, policyDir: POLICY_DIR } = tofuLayout(PKG_DIR);

type Cli = {
  readonly command: Command;
  readonly stack: Stack;
  readonly recoverCiIdentity: boolean;
  readonly repositoryPolicy: boolean;
  readonly alerting: boolean;
  readonly alertingStage: AlertingStage;
  readonly exclusions: readonly string[];
};

function flag(argv: readonly string[], name: string): string | null {
  const at = argv.indexOf(name);
  return at < 0 ? null : (argv[at + 1] ?? null);
}

function parseCli(argv: readonly string[]): Cli {
  const command = COMMANDS.find((name) => name === argv[0]);
  if (command === undefined) {
    fail(
      `usage: tofu.ts <${COMMANDS.join('|')}> --stack <${STACKS.join('|')}>`
    );
  }
  const stack = STACKS.find((name) => name === flag(argv, '--stack'));
  if (stack === undefined) fail(`--stack must be one of ${STACKS.join(', ')}`);
  const recoverCiIdentity = argv.includes('--recover-ci-identity');
  if (recoverCiIdentity) validateCiIdentityRecovery(command, stack);
  const repositoryPolicy = argv.includes('--repository-policy');
  if (repositoryPolicy) validateRepositoryPolicy(command, stack);
  const alerting = argv.includes('--alerting');
  if (alerting) validateAlertingDeployment(command, stack);
  if (
    [repositoryPolicy, recoverCiIdentity, alerting].filter(Boolean).length > 1
  )
    fail('Choose one bootstrap scope');
  return {
    command,
    stack,
    recoverCiIdentity,
    repositoryPolicy,
    alerting,
    alertingStage: ALERTING_SCOPE,
    exclusions: releasePlanExclusions(
      command,
      stack,
      process.env['TOFU_RUNTIME_FOUNDATION']
    ),
  };
}

function targetFor(stack: Stack): Target {
  if (GLOBAL_STACKS.includes(stack)) return { stack, env: null };
  const env = (process.env['SECRETS_ENV'] ?? '').trim();
  if (env.length === 0)
    fail('SECRETS_ENV is required (run through secrets-run)');
  envFile(env);
  return { stack, env };
}

async function toolEnvironment(
  target: Target,
  cli: Cli
): Promise<Record<string, string>> {
  if (cli.repositoryPolicy || cli.alerting) {
    const result = cli.alerting
      ? alertingDeploymentEnvironment(process.env, PATHS)
      : repositoryPolicyEnvironment(process.env, PATHS);
    if (result.missing.length > 0)
      fail(missingSecretsMessage(target.stack, result.missing));
    return result.env;
  }
  const label = `${target.stack}/${target.env ?? 'global'}`;
  const { env, missing } = cli.recoverCiIdentity
    ? ciIdentityRecoveryEnvironment(process.env, PATHS)
    : tofuEnvironment(process.env, PATHS, target);
  if (missing.length > 0) fail(missingSecretsMessage(target.stack, missing));
  if (target.stack === 'edge' || target.stack === 'restore-drill')
    return { ...env };
  return {
    ...env,
    TF_VAR_infisical_token: await infraOperation(
      `${label}: Infisical credentials`,
      () => resolveInfisicalToken()
    ),
  };
}

const PLAN_ATTEMPTS = 3;

function planOptionsFor(cli: Cli) {
  return {
    lock: cli.command === 'apply',
  } as const;
}

function planArgsFor(target: Target, cli: Cli): readonly string[] {
  const lock = planOptionsFor(cli);
  if (cli.recoverCiIdentity) return ciIdentityRecoveryPlanArgs(PATHS, lock);
  if (cli.repositoryPolicy) return repositoryPolicyPlanArgs(PATHS, lock);
  if (cli.alerting)
    return alertingDeploymentPlanArgs(PATHS, lock, cli.alertingStage);
  return planArgs(PATHS, target, lock);
}

function printPlanOutput(output: string): void {
  if (output.length === 0) return;
  process.stdout.write(output.endsWith('\n') ? output : `${output}\n`);
}

function shouldRetryPlan(output: string, attempt: number): boolean {
  return providerFailureIsTransient(output) && attempt < PLAN_ATTEMPTS;
}

async function planTarget(
  target: Target,
  env: Record<string, string>,
  cli: Cli
): Promise<number> {
  if ((await tofuInit(initArgs(PATHS, target), env)) !== 0)
    fail(`${target.stack}: tofu init failed`);
  const args = planArgsFor(target, cli);
  for (let attempt = 1; attempt <= PLAN_ATTEMPTS; attempt += 1) {
    const result = spawnTool('tofu', [...args, ...cli.exclusions], {
      env,
      capture: true,
    });
    const output = redactInfraOutput(`${result.stdout}${result.stderr}`, {
      ...process.env,
      ...env,
    });
    printPlanOutput(output);
    if (!planReadFailed(result.status)) return result.status;
    if (!shouldRetryPlan(output, attempt)) break;
    const waitMs = providerRetryWaitMs(output);
    console.error(
      `[infra] ${target.stack}: plan read failed, retrying (${String(attempt)}) after ${String(waitMs)}ms`
    );
    await Bun.sleep(waitMs);
  }
  fail(`${target.stack}: tofu plan failed`);
}

function checkPolicy(
  target: Target,
  env: Record<string, string>,
  cli: Cli
): PlanJson {
  const shown = spawnTool('tofu', showArgs(PATHS, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0)
    fail(`${target.stack}: tofu show failed: ${shown.stderr}`);
  const plan = parseShape(
    isPlanJson,
    JSON.parse(shown.stdout),
    `${target.stack}: tofu show output`
  );
  const marked: PlanJson =
    target.stack === 'restore-drill' ? { ...plan, restore_drill: true } : plan;
  const verdict = evaluatePlanPolicy(marked, POLICY_DIR, conftest);
  const denials = [
    ...verdict.denials,
    ...(cli.recoverCiIdentity ? ciIdentityRecoveryDenials(plan) : []),
    ...(cli.repositoryPolicy ? repositoryPolicyDenials(plan) : []),
    ...(cli.alerting ? alertingDeploymentDenials(plan) : []),
  ];
  if (denials.length > 0) {
    for (const denial of denials) console.error(`  ✗ ${denial}`);
    fail(
      `${target.stack}: plan refused by policy/stateful.rego — nothing was applied`
    );
  }
  writeLine(`[infra] ${target.stack}: plan passed policy/stateful.rego`);
  return plan;
}

const APPLY_ATTEMPTS = 3;
const APPLY_RETRY_WAIT_MS = 30_000;

async function retire(
  cli: Cli,
  target: Target,
  env: Record<string, string>,
  label: string
): Promise<'done' | 'continue'> {
  if (cli.recoverCiIdentity || cli.alerting) return 'continue';
  if (cli.repositoryPolicy) {
    const denials = repositoryPolicyRetirementDenials(
      movedSources(stackRetirementSources(PATHS, target))
    );
    if (denials.length > 0) fail(denials.join('\n'));
  }
  const retired = await applyRetirements({
    paths: PATHS,
    target,
    env,
    policyDir: POLICY_DIR,
    apply: cli.command === 'apply',
  });
  if (retired === 'retired') return 'continue';
  if (cli.command === 'drift') fail(`${label}: retirements are not applied`);
  writeLine(`[infra] preview: ${label}: retirements apply first`);
  return 'done';
}

async function prepareFoundation(
  cli: Cli,
  target: Target,
  initialEnv: Record<string, string>,
  label: string
): Promise<Record<string, string> | 'done'> {
  const { command } = cli;
  let env = initialEnv;
  if (target.stack !== 'foundation') return env;
  if (cli.exclusions.length > 0) {
    writeLine(
      '[infra] Grafana views are reconciled by a full foundation apply.'
    );
  } else {
    const lock = planOptionsFor(cli).lock;
    const scope = await planGrafanaScope({ paths: PATHS, target, env, lock });
    const previewed = await retireArchivedGrafana({
      paths: PATHS,
      target,
      env,
      policyDir: POLICY_DIR,
      preview: command !== 'apply',
      plan: scope,
    });
    if (previewed) {
      if (command === 'drift')
        fail(`${label}: archived Grafana state needs retirement`);
      return 'done';
    }
    const restore = grafanaRestore(scope);
    if (command === 'apply' && needsGrafanaRestore(restore))
      env = await restoreGrafana({
        paths: PATHS,
        target,
        env,
        policyDir: POLICY_DIR,
        lock,
        restore,
      });
    else if (restore.untaint.length > 0) {
      if (command === 'drift') fail(`${label}: Grafana views need a restore`);
      writeLine(
        `[infra] preview: Grafana restore follows on apply for ${restore.untaint.join(', ')}`
      );
      return 'done';
    }
  }
  return env;
}

function labelOf(target: Target): string {
  return `${target.stack}/${target.env ?? 'global'}`;
}

async function applyPlanned(
  cli: Cli,
  target: Target,
  env: Record<string, string>,
  firstRun: boolean
): Promise<'done' | 'retry'> {
  const { command } = cli;
  const label = labelOf(target);
  if (command === 'drift')
    fail(
      `${label}: live infrastructure drifted from libs/infra-shared-ts/tofu`
    );
  if (command === 'plan') return 'done';

  if (!firstRun) await backupState({ target, env });
  const result = spawnTool('tofu', applyArgs(PATHS, target), { env });
  const applied = result.status === 0;
  if (firstRun) await migrateToBucket(PATHS, target, env);
  if (applied) {
    writeLine(`[infra] ${label}: applied`);
    return 'done';
  }
  if (
    !firstRun &&
    providerFailureIsTransient(`${result.stdout}${result.stderr}`)
  )
    return 'retry';
  fail(`${label}: tofu apply failed`);
}

async function runOnce(
  cli: Cli,
  target: Target,
  firstRun: boolean
): Promise<'done' | 'retry'> {
  let env = await toolEnvironment(target, cli);
  const label = labelOf(target);
  if (planOptionsFor(cli).lock && !firstRun)
    await releaseAbandonedLock({ paths: PATHS, target, env, now: new Date() });
  if ((await retire(cli, target, env, label)) === 'done') return 'done';
  const prepared = await prepareFoundation(cli, target, env, label);
  if (prepared === 'done') return 'done';
  env = prepared;
  const status = await planTarget(target, env, cli);
  checkPolicy(target, env, cli);
  if (status === 0) {
    writeLine(`[infra] ${label}: no changes`);
    return 'done';
  }
  return applyPlanned(cli, target, env, firstRun);
}

async function run(cli: Cli, target: Target, firstRun: boolean): Promise<void> {
  for (let attempt = 1; attempt <= APPLY_ATTEMPTS; attempt += 1) {
    if ((await runOnce(cli, target, firstRun)) === 'done') return;
    if (attempt < APPLY_ATTEMPTS) {
      console.error(
        `[infra] ${target.stack}: apply hit a transient provider error, planning again (${String(attempt)})`
      );
      await Bun.sleep(APPLY_RETRY_WAIT_MS);
    }
  }
  fail(
    `${target.stack}: tofu apply failed after ${String(APPLY_ATTEMPTS)} attempts`
  );
}

function isFirstRun(stack: Stack): boolean {
  return (
    stack === 'bootstrap' &&
    (hasUnmigratedLocalState(PATHS) || !stateBackendExists(process.env))
  );
}

function isScopedBootstrap(cli: Cli): boolean {
  return cli.recoverCiIdentity || cli.repositoryPolicy || cli.alerting;
}

async function applyAlertingStages(cli: Cli, target: Target): Promise<void> {
  for (const stage of ALERTING_STAGES) {
    writeLine(`[infra] alerting: ${stage.name}`);
    await run({ ...cli, alertingStage: stage }, target, false);
  }
}

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2));
  const { command, stack } = cli;
  if (command === 'apply')
    requireConfiguredIdentity(process.env['PRODUCT_IDENTITY_JSON'], PRODUCT);
  const target = targetFor(stack);
  mkdirSync(join(PATHS.cacheDir, 'plugins'), { recursive: true });
  writeResolvedVarFiles(PATHS);
  const firstRun = isFirstRun(stack);
  if (isScopedBootstrap(cli) && firstRun)
    fail(
      'Scoped bootstrap operations require the existing encrypted remote state'
    );
  if (cli.alerting && command === 'apply') {
    await applyAlertingStages(cli, target);
    return;
  }
  if (!firstRun) return run(cli, target, false);

  writeLine(
    '[infra] bootstrap: first run (or resuming one) — using the local backend'
  );
  useLocalBackend(PATHS);
  process.on('exit', () => dropLocalBackend(PATHS));
  await run(cli, target, command === 'apply');
}

await main();
