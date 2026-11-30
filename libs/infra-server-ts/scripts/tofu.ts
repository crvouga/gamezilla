#!/usr/bin/env bun
// @io-wall-ok — CLI entry: spawns tofu / conftest, reads the env file.
/**
 * The one way OpenTofu runs in this repo.
 *
 *   bun run scripts/tofu.ts plan  --stack foundation   # read-only
 *   bun run scripts/tofu.ts apply --stack foundation   # plan → policy → apply
 *   bun run scripts/tofu.ts drift --stack edge         # fails on any change
 *   bun run scripts/tofu.ts apply --stack bootstrap    # global; run by a person
 *   bun run scripts/tofu.ts apply --stack fleet        # global; Release runs it
 *   bun run scripts/tofu.ts destroy --stack edge       # teardown (infra:destroy)
 *   bun run scripts/tofu.ts destroy --stack fleet --env <env>
 *   bun run scripts/tofu.ts apply   --stack restore-drill  # Infra's drill:
 *   bun run scripts/tofu.ts destroy --stack restore-drill  # copy, then remove
 *
 * `foundation` / `edge` run for the environment in `SECRETS_ENV` (whose
 * secrets `secrets-run` injected). Every run first writes the resolved var
 * files (`tofu-var-files.ts`) OpenTofu reads. Every apply:
 *
 *   1. plans to a file,
 *   2. refuses the plan if `policy/stateful.rego` denies it (deleting or
 *      replacing anything that may hold data, or a production mass delete),
 *   3. copies the current encrypted state object aside,
 *   4. applies exactly that saved plan.
 *
 * `destroy` is the same path with a destroy plan, run only by
 * `scripts/destroy-env.ts` (`bun run infra:destroy`): the policy is told the
 * environment's protection, so a standard environment tears down completely
 * and a production one is refused. The restore drill's stack is the one
 * other stack that deletes: its plans carry `restore_drill`, which lets the
 * policy delete that stack's disposable copy and nothing else. Nothing ever
 * applies without a plan.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tofuLayout } from '@libs/infra-server-ts/tofu-layout';
import {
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
  validateRepositoryPolicy,
} from '@libs/infra-shared-ts/repository-policy';
import type { Stack, Target } from '@libs/infra-shared-ts/tofu-command';
import {
  applyArgs,
  destroyPlanArgs,
  fleetEnvResources,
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
import { resolveAwsSession } from './aws-session';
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
import { forgetRetiredRemotes } from './retired-remote';
import { backupState } from './state-backup';
import { conftest, fail, spawnTool, tofuInit } from './tofu-process';
import { writeResolvedVarFiles } from './tofu-var-files';

type Command = 'plan' | 'apply' | 'drift' | 'destroy';

const COMMANDS: readonly Command[] = ['plan', 'apply', 'drift', 'destroy'];

type Teardown = PlanJson['teardown'];

const PKG_DIR = join(import.meta.dirname, '..');
const { paths: PATHS, policyDir: POLICY_DIR } = tofuLayout(PKG_DIR);

type Cli = {
  readonly command: Command;
  readonly stack: Stack;
  /** `destroy --stack fleet` only: the environment whose entries go. */
  readonly env: string | null;
  readonly recoverCiIdentity: boolean;
  readonly repositoryPolicy: boolean;
  readonly alerting: boolean;
  readonly exclusions: readonly string[];
};

function flag(argv: readonly string[], name: string): string | null {
  const at = argv.indexOf(name);
  return at < 0 ? null : (argv[at + 1] ?? null);
}

function parseCli(argv: readonly string[]): Cli {
  const command = argv[0] as Command;
  if (!COMMANDS.includes(command)) {
    fail(
      `usage: tofu.ts <${COMMANDS.join('|')}> --stack <${STACKS.join('|')}> [--env <env>]`
    );
  }
  const stack = flag(argv, '--stack') as Stack;
  if (!STACKS.includes(stack))
    fail(`--stack must be one of ${STACKS.join(', ')}`);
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
    env: flag(argv, '--env'),
    recoverCiIdentity,
    repositoryPolicy,
    alerting,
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
  envFile(env); // throws for an environment with no tofu/envs file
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
  const aws = cli.recoverCiIdentity
    ? null
    : await infraOperation(`${label}: AWS credentials`, (signal) =>
        resolveAwsSession(process.env, target.stack, signal)
      );
  const { env, missing } = cli.recoverCiIdentity
    ? ciIdentityRecoveryEnvironment(process.env, PATHS)
    : tofuEnvironment(process.env, PATHS, target, aws);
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

/** What a destroy plan covers: the whole stack, or one env's fleet entries. */
function teardownScope(target: Target, cli: Cli): readonly string[] {
  if (target.stack !== 'fleet') return [];
  if (cli.env === null) fail('destroy --stack fleet needs --env <env>');
  return fleetEnvResources(cli.env);
}

const PLAN_ATTEMPTS = 3;

/** Apply/destroy keep the lock; plan/drift must not abandon one when killed. */
function planOptionsFor(cli: Cli) {
  return {
    lock: cli.command === 'apply' || cli.command === 'destroy',
  } as const;
}

/** Plans to a file and returns the tofu exit code (0 no-op, 2 changes). */
async function planTarget(
  target: Target,
  env: Record<string, string>,
  cli: Cli
): Promise<number> {
  if ((await tofuInit(initArgs(PATHS, target), env)) !== 0)
    fail(`${target.stack}: tofu init failed`);
  const lock = planOptionsFor(cli);
  const args =
    cli.command === 'destroy'
      ? destroyPlanArgs(PATHS, target, teardownScope(target, cli))
      : cli.recoverCiIdentity
        ? ciIdentityRecoveryPlanArgs(PATHS, lock)
        : cli.repositoryPolicy
          ? repositoryPolicyPlanArgs(PATHS, lock)
          : cli.alerting
            ? alertingDeploymentPlanArgs(PATHS, lock)
            : planArgs(PATHS, target, lock);
  for (let attempt = 1; attempt <= PLAN_ATTEMPTS; attempt += 1) {
    const result = spawnTool('tofu', [...args, ...cli.exclusions], {
      env,
      capture: true,
    });
    const output = redactInfraOutput(`${result.stdout}${result.stderr}`, {
      ...process.env,
      ...env,
    });
    if (output.length > 0) {
      process.stdout.write(output.endsWith('\n') ? output : `${output}\n`);
    }
    if (!planReadFailed(result.status)) return result.status;
    const retry = providerFailureIsTransient(output) && attempt < PLAN_ATTEMPTS;
    if (!retry) break;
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
  teardown: Teardown,
  cli: Cli
): PlanJson {
  const shown = spawnTool('tofu', showArgs(PATHS, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0)
    fail(`${target.stack}: tofu show failed: ${shown.stderr}`);
  const plan = JSON.parse(shown.stdout) as PlanJson;
  const marked: PlanJson =
    target.stack === 'restore-drill' ? { ...plan, restore_drill: true } : plan;
  const verdict = evaluatePlanPolicy(
    teardown === undefined ? marked : { ...marked, teardown },
    POLICY_DIR,
    conftest
  );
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
  console.log(`[infra] ${target.stack}: plan passed policy/stateful.rego`);
  return plan;
}

/** The torn-down environment's protection, told to the policy. */
function teardownOf(target: Target, cli: Cli): Teardown {
  if (cli.command !== 'destroy') return undefined;
  if (target.stack === 'bootstrap')
    fail('the bootstrap stack is never destroyed');
  // Removing the drill's copy is not tearing the environment down.
  if (target.stack === 'restore-drill') return undefined;
  const name = target.env ?? cli.env;
  if (name === null) fail('destroy needs an environment');
  return { protection: envFile(name).protection };
}

const APPLY_ATTEMPTS = 3;
/** A provider API that timed out is often still finishing the call. */
const APPLY_RETRY_WAIT_MS = 30_000;

/**
 * State-only foundation steps that must precede the fully refreshed plan:
 * forget deleted remote objects, then retire or restore Grafana views.
 * Returns `done` when a preview or drift stops before that plan.
 */
async function prepareFoundation(
  cli: Cli,
  target: Target,
  initialEnv: Record<string, string>,
  label: string
): Promise<Record<string, string> | 'done'> {
  const { command } = cli;
  let env = initialEnv;
  if (target.stack !== 'foundation' || command === 'destroy') return env;
  if (
    await forgetRetiredRemotes({
      paths: PATHS,
      target,
      env,
      policyDir: POLICY_DIR,
      lock: planOptionsFor(cli).lock,
      preview: command !== 'apply',
    })
  ) {
    if (command === 'drift')
      fail(`${label}: deleted remote objects still need forgetting`);
    return 'done';
  }
  if (cli.exclusions.length > 0) {
    console.log(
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
      // Refreshing a tainted view needs the token the restore provides.
      if (command === 'drift') fail(`${label}: Grafana views need a restore`);
      console.log(
        `[infra] preview: Grafana restore follows on apply for ${restore.untaint.join(', ')}`
      );
      return 'done';
    }
  }
  return env;
}

/**
 * Plan, policy, backup, apply. An apply that fails on a transient provider
 * error returns `retry`: the saved plan is stale once part of it ran, so the
 * caller plans again against what the failed call left behind.
 */
async function runOnce(
  cli: Cli,
  target: Target,
  firstRun: boolean
): Promise<'done' | 'retry'> {
  const { command } = cli;
  let env = await toolEnvironment(target, cli);
  const label = `${target.stack}/${target.env ?? cli.env ?? 'global'}`;
  const teardown = teardownOf(target, cli);
  if (planOptionsFor(cli).lock && !firstRun)
    await releaseAbandonedLock({ paths: PATHS, target, env, now: new Date() });
  const prepared = await prepareFoundation(cli, target, env, label);
  if (prepared === 'done') return 'done';
  env = prepared;
  const status = await planTarget(target, env, cli);
  checkPolicy(target, env, teardown, cli);
  if (status === 0) {
    console.log(`[infra] ${label}: no changes`);
    return 'done';
  }
  if (command === 'drift')
    fail(
      `${label}: live infrastructure drifted from libs/infra-shared-ts/tofu`
    );
  if (command === 'plan') return 'done';

  if (!firstRun) await backupState({ target, env });
  const result = spawnTool('tofu', applyArgs(PATHS, target), { env });
  const applied = result.status === 0;
  // A partial first-run apply still created things; its state must reach the
  // bucket (or stay local for the next run) before this process exits.
  if (firstRun) await migrateToBucket(PATHS, target, env);
  if (applied) {
    console.log(`[infra] ${label}: applied`);
    return 'done';
  }
  if (
    !firstRun &&
    providerFailureIsTransient(`${result.stdout}${result.stderr}`)
  )
    return 'retry';
  fail(`${label}: tofu apply failed`);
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

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2));
  const { command, stack } = cli;
  if (command === 'apply' || command === 'destroy')
    requireConfiguredIdentity(process.env['PRODUCT_IDENTITY_JSON'], PRODUCT);
  const target = targetFor(stack);
  // TF_PLUGIN_CACHE_DIR must exist; a fresh CI checkout has no .cache.
  mkdirSync(join(PATHS.cacheDir, 'plugins'), { recursive: true });
  writeResolvedVarFiles(PATHS);
  const firstRun =
    stack === 'bootstrap' &&
    (hasUnmigratedLocalState(PATHS) || !stateBackendExists(process.env));
  if (
    (cli.recoverCiIdentity || cli.repositoryPolicy || cli.alerting) &&
    firstRun
  )
    fail(
      'Scoped bootstrap operations require the existing encrypted remote state'
    );
  if (!firstRun) return run(cli, target, false);

  console.log(
    '[infra] bootstrap: first run (or resuming one) — using the local backend'
  );
  useLocalBackend(PATHS);
  // `fail` exits the process, which skips `finally`: a stray override would
  // point a later run at local state, so it is removed on every exit.
  process.on('exit', () => dropLocalBackend(PATHS));
  await run(cli, target, command === 'apply');
}

await main();
