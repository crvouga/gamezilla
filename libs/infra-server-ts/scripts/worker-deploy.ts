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
 * upload (beside the migration), then deploy at 100%, smoke-check, and roll
 * back on failure. Rolling back by hand is `scripts/rollback.ts`.
 */
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { envFile } from '@libs/infra-shared-ts/envs';
import type {
  WorkerResources,
  WranglerConfig,
} from '@libs/infra-shared-ts/wrangler';
import { renderWranglerConfig } from '@libs/infra-shared-ts/wrangler';
import { requireConfiguredIdentity } from '@libs/product-brand-shared-ts/identity-input';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { SMOKE_PROBE_TIMEOUT_MS } from '../src/release-health';
import {
  currentVersionId,
  goLive,
  type ReleasePorts,
  type ReleaseRequest,
  type ReleaseResult,
  type Upload,
  uploadVersion,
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
function releasePorts(accountId: string): ReleasePorts {
  // Wrangler searches every parent directory for a config, so run it where
  // no ancestor holds the app's unrendered wrangler.toml (whose name is the
  // `{namespace}` placeholder). Name-only commands then read no config.
  const cacheDir = resolve(import.meta.dir, '../../..', '.cache', 'wrangler');
  mkdirSync(cacheDir, { recursive: true });
  return {
    wrangler: async (args) => {
      const outputFile = join(
        cacheDir,
        `wrangler-output.${process.pid}.ndjson`
      );
      rmSync(outputFile, { force: true });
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
          signal: AbortSignal.timeout(SMOKE_PROBE_TIMEOUT_MS),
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

/** What the upload phase hands the go-live phase, in `<appDir>/.cache`. */
type UploadRecord = {
  readonly message: string;
  readonly previous: string | null;
  readonly upload: Upload;
};

function uploadRecordPath(appDir: string): string {
  return join(appDir, '.cache', 'release-upload.json');
}

/**
 * Runs `use` with the release request: the rendered config and a secrets
 * file that exists only for the call.
 */
async function withRequest<T>(
  options: {
    readonly appDir: string;
    readonly secrets: Readonly<Record<string, string>>;
    readonly resources?: WorkerResources;
    readonly message: string;
  },
  use: (ports: ReleasePorts, request: ReleaseRequest) => Promise<T>
): Promise<T> {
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
    return await use(releasePorts(env.cloudflare.account_id), {
      workerName: env.worker.name,
      config,
      secretsFile,
      message: options.message,
      healthUrls: healthUrls(env),
    });
  } finally {
    rmSync(secretsFile, { force: true });
  }
}

/**
 * Upload phase: records the live version, then uploads this release as a
 * version that takes no traffic. Runs while the database migrates.
 */
export async function uploadAppWorker(options: {
  readonly appDir: string;
  readonly secrets: Readonly<Record<string, string>>;
  readonly resources?: WorkerResources;
  readonly message: string;
}): Promise<Upload> {
  return withRequest(options, async (ports, request) => {
    const previous = await currentVersionId(ports, request.workerName);
    const upload = await uploadVersion(ports, request);
    const record: UploadRecord = {
      message: options.message,
      previous: previous ?? null,
      upload,
    };
    writeFileSync(uploadRecordPath(options.appDir), JSON.stringify(record));
    return upload;
  });
}

/**
 * Go-live phase, after the migration: sends all traffic to the uploaded
 * version, smoke-checks `/api/health` on the apex and API hosts, and rolls
 * back to the version that was live before if either does not answer.
 */
export async function goLiveAppWorker(options: {
  readonly appDir: string;
  readonly secrets: Readonly<Record<string, string>>;
  readonly resources?: WorkerResources;
  readonly message: string;
}): Promise<ReleaseResult> {
  const record = JSON.parse(
    readFileSync(uploadRecordPath(options.appDir), 'utf8')
  ) as UploadRecord;
  if (record.message !== options.message) {
    throw new Error(
      `the uploaded version is for ${record.message}, not ${options.message}`
    );
  }
  const env = activeEnvFile();
  const result = await withRequest(options, (ports, request) =>
    goLive(ports, request, record.upload, record.previous ?? undefined)
  );
  rmSync(uploadRecordPath(options.appDir), { force: true });
  writeSummary([
    `### Released ${env.worker.name}`,
    '',
    `- Version: \`${result.versionId}\``,
    `- Previous version: \`${result.previousVersionId ?? 'none'}\``,
    `- Roll back: \`gh workflow run deploy.yml -f rollback=true\``,
  ]);
  return result;
}
