// @io-wall-ok — deploy helper shared by the Worker apps' deploy scripts.
/**
 * Ships a Worker to the environment in `SECRETS_ENV`. The config is
 * `wrangler.toml` rendered for the environment (its name, local Durable
 * Object binding and the ids of resources OpenTofu made for it); secrets
 * upload with the version. Hostnames are not wrangler's: OpenTofu binds them.
 * Nothing here ever deletes a Worker — a Durable Object migration error fails
 * the release.
 *
 * The application Worker releases as a version (`src/worker-release.ts`):
 * upload, deploy at 100%, smoke-check, roll back on failure.
 */
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { envFile } from '@libs/infra-shared-ts/envs';
import type {
  WorkerResources,
  WranglerConfig,
} from '@libs/infra-shared-ts/wrangler';
import {
  renderAdminWranglerConfig,
  renderWranglerConfig,
} from '@libs/infra-shared-ts/wrangler';
import { requireConfiguredIdentity } from '@libs/product-brand-shared-ts/identity-input';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import {
  deployVersion,
  previousVersionId,
  type ReleasePorts,
  type ReleaseResult,
  releaseWorker,
  type WranglerResult,
} from '../src/worker-release';

export function activeEnvFile(): EnvFile {
  const name = (process.env['SECRETS_ENV'] ?? '').trim();
  if (name.length === 0) throw new Error('SECRETS_ENV is required');
  return envFile(name);
}

function readBaseConfig(appDir: string): WranglerConfig {
  return Bun.TOML.parse(
    readFileSync(join(appDir, 'wrangler.toml'), 'utf8')
  ) as WranglerConfig;
}

/** Writes `<appDir>/.cache/wrangler.<label>.json`; returns its path. */
function writeConfig(
  appDir: string,
  label: string,
  config: WranglerConfig
): string {
  const outDir = join(appDir, '.cache');
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, `wrangler.${label}.json`);
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return path;
}

function writeRenderedWranglerConfig(
  appDir: string,
  resources: WorkerResources = {}
): string {
  const env = activeEnvFile();
  return writeConfig(
    appDir,
    env.env,
    renderWranglerConfig(readBaseConfig(appDir), env, resources)
  );
}

function runWrangler(options: {
  readonly appDir: string;
  readonly label: string;
  readonly config: string;
  readonly accountId: string;
  readonly secrets: Readonly<Record<string, string>>;
}): void {
  const secretsFile = join(
    options.appDir,
    '.cache',
    `secrets.${process.pid}.json`
  );
  const args = ['deploy', '--config', options.config];
  if (Object.keys(options.secrets).length > 0) {
    writeFileSync(secretsFile, JSON.stringify(options.secrets), {
      mode: 0o600,
    });
    args.push('--secrets-file', secretsFile);
  }
  try {
    const result = Bun.spawnSync(['wrangler', ...args], {
      cwd: options.appDir,
      env: {
        ...process.env,
        CLOUDFLARE_ACCOUNT_ID: options.accountId,
        WRANGLER_SEND_METRICS: 'false',
      },
      stdout: 'inherit',
      stderr: 'inherit',
    });
    if (result.exitCode !== 0) {
      throw new Error(
        `${options.label} worker: wrangler deploy failed (exit ${String(result.exitCode)})`
      );
    }
  } finally {
    rmSync(secretsFile, { force: true });
  }
}

function wranglerEnv(accountId: string): Record<string, string | undefined> {
  return {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: accountId,
    WRANGLER_SEND_METRICS: 'false',
  };
}

function readOutput(path: string): WranglerResult['output'] {
  let text = '';
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** Wrangler, the health probe and the clock, as the release's ports. */
function releasePorts(appDir: string, accountId: string): ReleasePorts {
  const cacheDir = join(appDir, '.cache');
  mkdirSync(cacheDir, { recursive: true });
  return {
    wrangler: async (args) => {
      const outputFile = join(
        cacheDir,
        `wrangler-output.${process.pid}.ndjson`
      );
      rmSync(outputFile, { force: true });
      // `.cache` holds no wrangler.toml, so commands that name the Worker
      // never read the unrendered one.
      const proc = Bun.spawn(['wrangler', ...args], {
        cwd: cacheDir,
        env: {
          ...wranglerEnv(accountId),
          WRANGLER_OUTPUT_FILE_PATH: outputFile,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      if (!args.includes('--json')) process.stdout.write(stdout);
      process.stderr.write(stderr);
      const output = readOutput(outputFile);
      rmSync(outputFile, { force: true });
      return { exitCode, stdout, stderr, output };
    },
    probe: async (url) => {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(10_000),
        });
        if (response.status !== 200) return false;
        const body = (await response.json()) as { status?: unknown };
        return body.status === 'ok';
      } catch {
        return false;
      }
    },
    sleep: (ms) => Bun.sleep(ms),
    log: (line) => console.log(line),
  };
}

function healthUrls(env: EnvFile): readonly string[] {
  return [env.hosts.apex, env.hosts.api].map(
    (host) => `https://${host}/api/health`
  );
}

function writeSummary(lines: readonly string[]): void {
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
}

/**
 * Releases the application Worker as one version: upload, deploy at 100%,
 * smoke-check `/api/health` on the apex and API hosts, and roll back to the
 * version that was live before if either does not answer.
 */
export async function releaseAppWorker(options: {
  readonly appDir: string;
  readonly secrets: Readonly<Record<string, string>>;
  readonly resources?: WorkerResources;
  readonly message: string;
}): Promise<ReleaseResult> {
  requireConfiguredIdentity(process.env['PRODUCT_IDENTITY_JSON'], PRODUCT);
  const env = activeEnvFile();
  const config = writeRenderedWranglerConfig(options.appDir, options.resources);
  const secretsFile = join(
    options.appDir,
    '.cache',
    `secrets.${process.pid}.json`
  );
  writeFileSync(secretsFile, JSON.stringify(options.secrets), { mode: 0o600 });
  try {
    const result = await releaseWorker(
      releasePorts(options.appDir, env.cloudflare.account_id),
      {
        workerName: env.worker.name,
        config,
        secretsFile,
        message: options.message,
        healthUrls: healthUrls(env),
      }
    );
    writeSummary([
      `### Released ${env.worker.name}`,
      '',
      `- Version: \`${result.versionId}\``,
      `- Previous version: \`${result.previousVersionId ?? 'none'}\``,
      `- Roll back: \`gh workflow run deploy.yml -f version_id=${result.previousVersionId ?? '<id>'}\``,
    ]);
    return result;
  } finally {
    rmSync(secretsFile, { force: true });
  }
}

/**
 * Sends all of the application Worker's traffic to `versionId`, or to the
 * version live before the current one when it is omitted. Nothing is built.
 */
export async function rollbackAppWorker(options: {
  readonly appDir: string;
  readonly versionId?: string;
}): Promise<string> {
  const env = activeEnvFile();
  const ports = releasePorts(options.appDir, env.cloudflare.account_id);
  const target =
    options.versionId ?? (await previousVersionId(ports, env.worker.name));
  await deployVersion(ports, env.worker.name, target, `rollback to ${target}`);
  writeSummary([
    `### Rolled back ${env.worker.name}`,
    '',
    `- Version: \`${target}\``,
  ]);
  return target;
}

export function deployAdminWorker(options: {
  readonly appDir: string;
  readonly secrets: Readonly<Record<string, string>>;
  readonly hyperdriveId: string;
}): void {
  requireConfiguredIdentity(process.env['PRODUCT_IDENTITY_JSON'], PRODUCT);
  const env = activeEnvFile();
  const config = renderAdminWranglerConfig(
    readBaseConfig(options.appDir),
    env,
    options.hyperdriveId
  );
  runWrangler({
    appDir: options.appDir,
    label: 'admin',
    config: writeConfig(options.appDir, env.env, config),
    accountId: env.cloudflare.account_id,
    secrets: options.secrets,
  });
}
