/**
 * Ships one Worker as an immutable version and makes it live atomically:
 *
 *   wrangler versions upload   the bundle, assets, bindings and secrets
 *   wrangler versions deploy   <id>@100%: assets, API, Durable Objects and
 *                              cron handlers switch together
 *   smoke check                each health URL answers `{ status: "ok" }`
 *
 * A failed smoke check redeploys the version that was live before, then
 * fails. A version that carries a new Durable Object migration cannot be
 * uploaded (Cloudflare applies migrations only on `wrangler deploy`), so that
 * one release uses `wrangler deploy`; it is just as atomic, but rolling back
 * past it keeps the migration.
 *
 * Every side effect goes through `ReleasePorts`; the wall adapter is
 * `scripts/worker-deploy.ts`.
 */

export type WranglerResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  /** Entries wrangler wrote to `WRANGLER_OUTPUT_FILE_PATH`. */
  readonly output: readonly Readonly<Record<string, unknown>>[];
};

export type ReleasePorts = {
  readonly wrangler: (args: readonly string[]) => Promise<WranglerResult>;
  /** True when `url` answers 200 with `{ "status": "ok" }`. */
  readonly probe: (url: string) => Promise<boolean>;
  readonly sleep: (ms: number) => Promise<void>;
  readonly log: (line: string) => void;
};

export type ReleaseRequest = {
  readonly workerName: string;
  /** The rendered wrangler config (`render-wrangler`). */
  readonly config: string;
  readonly secretsFile?: string;
  /** Recorded on the version and the deployment (the commit). */
  readonly message: string;
  readonly healthUrls: readonly string[];
};

export type ReleaseResult = {
  readonly versionId: string;
  readonly previousVersionId: string | undefined;
  readonly mode: 'version' | 'migration';
};

/** Probes per URL, `SMOKE_INTERVAL_MS` apart: about a minute in all. */
export const SMOKE_ATTEMPTS = 12;
export const SMOKE_INTERVAL_MS = 5000;

const PENDING_MIGRATION = /pending Durable Object migration/i;
const VERSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Traffic = { readonly version_id: string; readonly percentage: number };
type Deployment = { readonly versions: readonly Traffic[] };

function failure(label: string, result: WranglerResult): Error {
  const detail = (result.stderr || result.stdout).trim().split('\n').slice(-5);
  return new Error(
    `wrangler ${label} failed (exit ${String(result.exitCode)}): ${detail.join(' | ')}`
  );
}

async function wranglerOk(
  ports: ReleasePorts,
  label: string,
  args: readonly string[]
): Promise<WranglerResult> {
  const result = await ports.wrangler(args);
  if (result.exitCode !== 0) throw failure(label, result);
  return result;
}

/** The version serving all traffic in `deployment`. */
function liveVersion(deployment: Deployment): string | undefined {
  const top = [...deployment.versions].sort(
    (a, b) => b.percentage - a.percentage
  )[0];
  return top?.version_id;
}

function parseJson<T>(label: string, text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`wrangler ${label} printed no JSON: ${text.slice(0, 200)}`);
  }
}

/** The live version id, or `undefined` for a Worker never deployed. */
export async function currentVersionId(
  ports: ReleasePorts,
  workerName: string
): Promise<string | undefined> {
  const args = ['deployments', 'status', '--name', workerName, '--json'];
  const result = await ports.wrangler(args);
  if (result.exitCode !== 0) {
    if (/has no deployments|does not exist|10007/i.test(result.stderr))
      return undefined;
    throw failure('deployments status', result);
  }
  return liveVersion(parseJson('deployments status', result.stdout));
}

/** The version that was live before the current one. */
export async function previousVersionId(
  ports: ReleasePorts,
  workerName: string
): Promise<string> {
  const result = await wranglerOk(ports, 'deployments list', [
    'deployments',
    'list',
    '--name',
    workerName,
    '--json',
  ]);
  const deployments = parseJson<readonly Deployment[]>(
    'deployments list',
    result.stdout
  );
  const live = deployments.map(liveVersion);
  const current = live.at(-1);
  const previous = live.findLast((id) => id !== undefined && id !== current);
  if (previous === undefined) {
    throw new Error(`${workerName} has no earlier version to roll back to`);
  }
  return previous;
}

function outputVersionId(
  result: WranglerResult,
  type: 'version-upload' | 'deploy'
): string {
  const entry = result.output.find((e) => e['type'] === type);
  const id = entry?.['version_id'];
  if (typeof id !== 'string' || !VERSION_ID.test(id)) {
    throw new Error(`wrangler wrote no ${type} version id`);
  }
  return id;
}

/** Sends all traffic to `versionId`, atomically. */
export async function deployVersion(
  ports: ReleasePorts,
  workerName: string,
  versionId: string,
  message: string
): Promise<void> {
  if (!VERSION_ID.test(versionId)) {
    throw new Error(`'${versionId}' is not a Worker version id`);
  }
  await wranglerOk(ports, 'versions deploy', [
    'versions',
    'deploy',
    `${versionId}@100%`,
    '--name',
    workerName,
    '--message',
    message,
    '--yes',
  ]);
}

function secretsArgs(request: ReleaseRequest): readonly string[] {
  return request.secretsFile === undefined
    ? []
    : ['--secrets-file', request.secretsFile];
}

async function ship(
  ports: ReleasePorts,
  request: ReleaseRequest
): Promise<{ versionId: string; mode: ReleaseResult['mode'] }> {
  const config = ['--config', request.config];
  const message = ['--message', request.message];
  const upload = await ports.wrangler([
    'versions',
    'upload',
    ...config,
    ...secretsArgs(request),
    ...message,
  ]);
  if (upload.exitCode === 0) {
    const versionId = outputVersionId(upload, 'version-upload');
    await deployVersion(ports, request.workerName, versionId, request.message);
    // Cron schedules belong to the Worker, not a version.
    await wranglerOk(ports, 'triggers deploy', [
      'triggers',
      'deploy',
      ...config,
    ]);
    return { versionId, mode: 'version' };
  }
  if (!PENDING_MIGRATION.test(`${upload.stderr}\n${upload.stdout}`)) {
    throw failure('versions upload', upload);
  }
  ports.log(
    'This release adds a Durable Object migration: deploying it with `wrangler deploy`.'
  );
  const deployed = await wranglerOk(ports, 'deploy', [
    'deploy',
    ...config,
    ...secretsArgs(request),
    ...message,
  ]);
  return { versionId: outputVersionId(deployed, 'deploy'), mode: 'migration' };
}

async function healthy(ports: ReleasePorts, url: string): Promise<boolean> {
  for (let attempt = 1; attempt <= SMOKE_ATTEMPTS; attempt += 1) {
    if (await ports.probe(url)) return true;
    if (attempt < SMOKE_ATTEMPTS) await ports.sleep(SMOKE_INTERVAL_MS);
  }
  return false;
}

/** The health URLs that never answered ok. */
export async function smokeCheck(
  ports: ReleasePorts,
  urls: readonly string[]
): Promise<readonly string[]> {
  const results = await Promise.all(urls.map((url) => healthy(ports, url)));
  return urls.filter((_, index) => !results[index]);
}

/** Uploads, deploys at 100%, smoke-checks, and rolls back on failure. */
export async function releaseWorker(
  ports: ReleasePorts,
  request: ReleaseRequest
): Promise<ReleaseResult> {
  const previous = await currentVersionId(ports, request.workerName);
  const { versionId, mode } = await ship(ports, request);
  ports.log(`Version ${versionId} is live; smoke-checking.`);
  const failed = await smokeCheck(ports, request.healthUrls);
  if (failed.length === 0) {
    return { versionId, previousVersionId: previous, mode };
  }
  if (previous === undefined) {
    throw new Error(
      `${failed.join(', ')} did not answer ok, and there is no earlier version to roll back to`
    );
  }
  await deployVersion(
    ports,
    request.workerName,
    previous,
    `rollback: ${request.message} failed its smoke check`
  );
  throw new Error(
    `${failed.join(', ')} did not answer ok after version ${versionId}; rolled back to ${previous}`
  );
}
