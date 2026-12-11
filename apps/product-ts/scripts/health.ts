#!/usr/bin/env bun
// @io-wall-ok process environment

import { spawn } from 'node:child_process';
import { relative } from 'node:path';
import { isProductionEnv } from '@libs/infra-shared-ts/env-file';
import { LOCAL_SECRETS_ENV, secretsEnv } from '@libs/infra-shared-ts/envs';
import { exportSecretsMapLive } from '@libs/secrets-server-ts/secrets-io';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import type { Environment, HealthLanes } from './health-hosts';
import { ENVIRONMENT_NEEDS, healthLanes, hostSkips } from './health-hosts';
import {
  FEATURE_DIRS,
  OBJECTIVE_DIRS,
  PACKAGE_DIR,
  REPO_ROOT,
} from './health-paths';
import { keepObjectiveFailures, recordChecks } from './health-recording';
import type { Cli } from './health-scope';
import {
  liveDomains,
  parseCli,
  scopedSpecs,
  selectSpecs,
  targetEnv,
} from './health-scope';
import { freshDirs, writeFeatureStubs, writeSloStubs } from './health-stubs';

const SCENARIO_TIMEOUT_MS = 15 * 60 * 1000;

function environmentOffers(): {
  readonly name: string;
  readonly offers: Environment;
} {
  const env = secretsEnv(
    process.env['SECRETS_ENV']?.trim() || LOCAL_SECRETS_ENV
  );
  return {
    name: env.env,
    offers: {
      production: isProductionEnv(env),
      observability:
        (process.env['OBSERVABILITY_ENABLED'] ?? '').trim() !== '0',
      deployment: true,
    },
  };
}

function writeStubs(
  cli: Cli,
  environment: { readonly name: string; readonly offers: Environment }
): { readonly lanes: HealthLanes; readonly features: readonly string[] } {
  const { offers } = environment;
  const selection = selectSpecs({ all: scopedSpecs(cli), cli });
  if (!selection.ok) {
    console.error(`health: ${selection.error} (${liveDomains().join(', ')})`);
    process.exit(1);
  }
  freshDirs(cli.objectives ? OBJECTIVE_DIRS : FEATURE_DIRS);
  if (cli.objectives) {
    return {
      lanes: {
        browser: writeSloStubs(
          selection.specs,
          OBJECTIVE_DIRS,
          environment.name
        ),
        browserFree: [],
      },
      features: [],
    };
  }
  const lanes = healthLanes(selection.specs);
  return {
    lanes: {
      browser: writeFeatureStubs(offers, lanes.browser, FEATURE_DIRS),
      browserFree: writeFeatureStubs(offers, lanes.browserFree, FEATURE_DIRS),
    },
    features: selection.specs
      .map((path) => slashPath(relative(REPO_ROOT, path)))
      .filter((uri) => !hostSkips(offers, uri).wholeFeature),
  };
}

function applyTarget(target: string | undefined): void {
  if (target === undefined) return;
  const env = targetEnv(target);
  if (env === null) {
    console.error(
      `health: --target ${target} is not a deployed environment (prd, production)`
    );
    process.exit(1);
  }
  process.env['SECRETS_ENV'] = env;
}

export function healthTestArguments(
  cli: Cli,
  stubs: readonly string[]
): readonly string[] {
  return [
    'test',
    '--timeout',
    String(SCENARIO_TIMEOUT_MS),
    '--max-concurrency',
    '1',
    ...cli.bunArgs,
    ...stubs,
  ];
}

export function healthTestEnvironment(input: {
  readonly environment: string;
  readonly tags: string;
  readonly vars: NodeJS.ProcessEnv;
  readonly secrets: ReadonlyMap<string, string>;
  readonly browser?: boolean;
}): NodeJS.ProcessEnv {
  return {
    ...input.vars,
    ...Object.fromEntries(input.secrets),
    SPEC_TAGS: input.tags,
    SPEC_WORLD: 'live',
    SECRETS_ENV: input.environment,
    ...(input.browser === false ? { LIVE_BROWSER: '0' } : {}),
  };
}

export function lanesStatus(statuses: readonly (number | null)[]): number {
  for (const status of statuses) if (status !== 0) return status ?? 1;
  return 0;
}

export type LaneRun = {
  readonly stubs: readonly string[];
  readonly browser: boolean;
};

export function laneRuns(lanes: HealthLanes): readonly LaneRun[] {
  return [
    ...(lanes.browser.length === 0
      ? []
      : [{ stubs: lanes.browser, browser: true }]),
    ...lanes.browserFree.map((stub) => ({ stubs: [stub], browser: false })),
  ];
}

async function runLanes(
  cli: Cli,
  lanes: HealthLanes,
  environment: Omit<Parameters<typeof healthTestEnvironment>[0], 'browser'>
): Promise<readonly (number | null)[]> {
  const run = ({ stubs, browser }: LaneRun) =>
    new Promise<number | null>((done) => {
      const output: Buffer[] = [];
      const child = spawn('bun', healthTestArguments(cli, stubs), {
        cwd: PACKAGE_DIR,
        stdio: browser ? 'inherit' : ['ignore', 'pipe', 'pipe'],
        env: healthTestEnvironment({ ...environment, browser }),
      });
      child.stdout?.on('data', (chunk: Buffer) => output.push(chunk));
      child.stderr?.on('data', (chunk: Buffer) => output.push(chunk));
      if (!browser)
        process.stdout.write(`health: ${stubs.join(' ')} started\n`);
      child
        .on('error', () => done(1))
        .on('close', (code) => {
          process.stdout.write(Buffer.concat(output));
          done(code);
        });
    });
  return Promise.all(laneRuns(lanes).map(run));
}

if (import.meta.main) {
  const feature = process.env['HEALTH_SPEC']?.trim();
  const cli = parseCli([
    ...process.argv.slice(2),
    ...(feature ? [feature] : []),
  ]);
  if ((cli.synthetic || cli.release) && cli.objectives) {
    console.error('health: --synthetic and --release do not run objectives');
    process.exit(1);
  }
  applyTarget(cli.target);
  const { name, offers } = environmentOffers();
  const tags = cli.tags ?? '';
  const missing = ENVIRONMENT_NEEDS.filter((need) => !offers[need]);
  const label = cli.release
    ? 'release health'
    : cli.synthetic
      ? 'synthetic'
      : 'health';
  process.stdout.write(
    `${label}${cli.objectives ? ' objectives' : ''}: ${name}${missing.length > 0 ? ` — without ${missing.join(', ')}` : ''}${tags.length > 0 ? ` — ${tags}` : ''}\n`
  );
  const { lanes, features } = writeStubs(cli, { name, offers });
  if (lanes.browser.length + lanes.browserFree.length === 0) {
    console.error('health: nothing to run');
    process.exit(1);
  }
  const secrets = await exportSecretsMapLive(name);
  const statuses = await runLanes(cli, lanes, {
    environment: name,
    tags,
    vars: process.env,
    secrets,
  });
  const evidenceLanded = await recordChecks({
    cli,
    environment: name,
    features,
    secrets,
  });
  if (cli.objectives) keepObjectiveFailures(name);
  process.exit(lanesStatus(statuses) || (evidenceLanded ? 0 : 1));
}
