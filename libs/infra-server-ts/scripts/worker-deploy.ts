// @io-wall-ok timers network filesystem process environment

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
import { isReadinessBody } from '../src/canary';
import {
  fieldOf,
  type Guard,
  type Infer,
  isJsonRecord,
  literal,
  nullable,
  parseShape,
  shape,
  text,
} from '../src/wire-shape';
import {
  currentVersionId,
  goLive,
  type ReleasePorts,
  type ReleaseRequest,
  type ReleaseResult,
  type ReleaseRoute,
  type Upload,
  uploadVersion,
  type WranglerResult,
} from '../src/worker-release';
import { writeLine } from './stdout-line';

export function activeEnvFile(): EnvFile {
  const name = (process.env['SECRETS_ENV'] ?? '').trim();
  if (name.length === 0) throw new Error('SECRETS_ENV is required');
  return envFile(name);
}

function readBaseConfig(appDir: string): WranglerConfig {
  return parseShape(
    isJsonRecord,
    Bun.TOML.parse(readFileSync(join(appDir, 'wrangler.toml'), 'utf8')),
    'wrangler.toml'
  );
}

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
  let content = '';
  try {
    content = readFileSync(path, 'utf8');
  } catch {
    return [];
  }
  return content
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) =>
      parseShape(isJsonRecord, JSON.parse(line), 'wrangler output line')
    );
}

function releasePorts(accountId: string): ReleasePorts {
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
    probe: async (url, timeoutMs) => {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.status !== 200) return false;
        const body: unknown = await response.json();
        if (url.endsWith('/api/health/ready')) return isReadinessBody(body);
        return isReadinessBody(body) || fieldOf(body, 'status') === 'ok';
      } catch {
        return false;
      }
    },
    sleep: (ms) => Bun.sleep(ms),
    log: (line) => writeLine(line),
  };
}

function healthUrls(env: EnvFile): readonly string[] {
  return [env.hosts.apex, env.hosts.api].map(
    (host) => `https://${host}/api/health/ready`
  );
}

function writeSummary(lines: readonly string[]): void {
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
}

const versionUploadShape = shape({ mode: literal('version'), versionId: text });
const migrationUploadShape = shape({ mode: literal('migration') });

const uploadShape: Guard<Upload> = (value): value is Upload =>
  versionUploadShape(value) || migrationUploadShape(value);

const uploadRecordShape = shape({
  message: text,
  previous: nullable(text),
  upload: uploadShape,
});

type UploadRecord = Infer<typeof uploadRecordShape>;

function uploadRecordPath(appDir: string): string {
  return join(appDir, '.cache', 'release-upload.json');
}

function readUploadRecord(appDir: string): UploadRecord {
  return parseShape(
    uploadRecordShape,
    JSON.parse(readFileSync(uploadRecordPath(appDir), 'utf8')),
    'release upload record'
  );
}

export function uploadedRelease(appDir: string): Upload {
  return readUploadRecord(appDir).upload;
}

type ReleaseOptions = {
  readonly appDir: string;
  readonly secrets: Readonly<Record<string, string>>;
  readonly resources?: WorkerResources;
  readonly message: string;
  readonly handover?: boolean;
  readonly route?: ReleaseRoute;
};

async function withRequest<T>(
  options: ReleaseOptions,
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
      ...(options.route === undefined ? {} : { route: options.route }),
    });
  } finally {
    rmSync(secretsFile, { force: true });
  }
}

export async function uploadAppWorker(
  options: ReleaseOptions
): Promise<Upload> {
  return withRequest(options, async (ports, request) => {
    const previous = await currentVersionId(ports, request.workerName);
    const upload: Upload = options.handover
      ? { mode: 'migration' }
      : await uploadVersion(ports, request);
    if (options.handover)
      ports.log(
        `${request.workerName} is taking over from the Worker it replaces: it ships with \`wrangler deploy\`.`
      );
    const record: UploadRecord = {
      message: options.message,
      previous: previous ?? null,
      upload,
    };
    writeFileSync(uploadRecordPath(options.appDir), JSON.stringify(record));
    return upload;
  });
}

export async function goLiveAppWorker(
  options: ReleaseOptions
): Promise<ReleaseResult> {
  const record = readUploadRecord(options.appDir);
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
