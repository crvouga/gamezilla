/**
 * Ships one Worker as an immutable version and makes it live atomically, in
 * two phases so the upload overlaps the database migration:
 *
 *   uploadVersion   wrangler versions upload: the bundle, assets, bindings
 *                   and secrets, taking no traffic
 *   goLive          wrangler versions deploy <id>@100%: assets, API, Durable
 *                   Objects and cron handlers switch together; then each
 *                   health URL must answer `{ status: "ok" }`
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

/** Probes per URL, `SMOKE_INTERVAL_MS` apart: at most 40 seconds before a rollback. */
export const SMOKE_ATTEMPTS = 20;
export const SMOKE_INTERVAL_MS = 2000;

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

/** Only the version GET before Wrangler prints its current deployment is replayable. */
function failedVersionRead(result: WranglerResult): boolean {
  const output = `${result.stdout}\n${result.stderr}`;
  return (
    /\[code: 10500\]/.test(output) &&
    /Cloudflare API \(\/accounts\/[^/\s]+\/workers\/scripts\/[^/\s]+\/versions\/[0-9a-f-]+\) failed/.test(
      output
    ) &&
    output.includes('Fetching latest deployment') &&
    !output.includes('Your current deployment has')
  );
}

/** Sends all traffic to one version; recovers only failed reads before cutover. */
export async function deployVersion(
  ports: ReleasePorts,
  deployment: {
    readonly workerName: string;
    readonly versionId: string;
    readonly message: string;
    readonly previous: string | undefined;
  }
): Promise<void> {
  if (!VERSION_ID.test(deployment.versionId)) {
    throw new Error(`'${deployment.versionId}' is not a Worker version id`);
  }
  const args = [
    'versions',
    'deploy',
    `${deployment.versionId}@100%`,
    '--name',
    deployment.workerName,
    '--message',
    deployment.message,
    '--yes',
  ];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await ports.wrangler(args);
    if (result.exitCode === 0) return;
    if (attempt === 2 || !failedVersionRead(result)) {
      throw failure('versions deploy', result);
    }
    const delay = 2000 * (attempt + 1);
    ports.log(
      `Cloudflare version read failed (10500); retrying in ${delay}ms (${attempt + 1}/2).`
    );
    await ports.sleep(delay);
    await requireUnchangedVersion(
      ports,
      deployment.workerName,
      deployment.previous
    );
  }
}

async function requireUnchangedVersion(
  ports: ReleasePorts,
  workerName: string,
  previous: string | undefined
): Promise<void> {
  const live = await currentVersionId(ports, workerName);
  if (live !== previous) {
    throw new Error(
      `${workerName} moved from ${previous ?? 'none'} to ${live ?? 'none'} during this release (a rollback?); not releasing over it`
    );
  }
}

function secretsArgs(request: ReleaseRequest): readonly string[] {
  return request.secretsFile === undefined
    ? []
    : ['--secrets-file', request.secretsFile];
}

/**
 * What `uploadVersion` left for `goLive`: a version ready to take traffic, or
 * a Durable Object migration that only `wrangler deploy` can ship.
 */
export type Upload =
  | { readonly mode: 'version'; readonly versionId: string }
  | { readonly mode: 'migration' };

/**
 * Uploads the bundle, assets, bindings and secrets as a version that takes no
 * traffic yet, so it can run while the database migrates.
 */
export async function uploadVersion(
  ports: ReleasePorts,
  request: ReleaseRequest
): Promise<Upload> {
  const upload = await ports.wrangler([
    'versions',
    'upload',
    '--config',
    request.config,
    ...secretsArgs(request),
    '--message',
    request.message,
  ]);
  if (upload.exitCode === 0) {
    return {
      mode: 'version',
      versionId: outputVersionId(upload, 'version-upload'),
    };
  }
  if (!PENDING_MIGRATION.test(`${upload.stderr}\n${upload.stdout}`)) {
    throw failure('versions upload', upload);
  }
  ports.log(
    'This release adds a Durable Object migration: it ships with `wrangler deploy`.'
  );
  return { mode: 'migration' };
}

async function ship(
  ports: ReleasePorts,
  request: ReleaseRequest,
  upload: Upload,
  previous: string | undefined
): Promise<string> {
  const config = ['--config', request.config];
  if (upload.mode === 'version') {
    await deployVersion(ports, {
      workerName: request.workerName,
      versionId: upload.versionId,
      message: request.message,
      previous,
    });
    // Cron schedules belong to the Worker, not a version.
    await wranglerOk(ports, 'triggers deploy', [
      'triggers',
      'deploy',
      ...config,
    ]);
    return upload.versionId;
  }
  const deployed = await wranglerOk(ports, 'deploy', [
    'deploy',
    ...config,
    ...secretsArgs(request),
    '--message',
    request.message,
  ]);
  return outputVersionId(deployed, 'deploy');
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

/**
 * Sends all traffic to the uploaded version, smoke-checks it, and redeploys
 * `previous` if it does not answer. Refuses to move traffic when production
 * is no longer on `previous`: someone rolled back while this release ran, and
 * the rollback wins.
 */
export async function goLive(
  ports: ReleasePorts,
  request: ReleaseRequest,
  upload: Upload,
  previous: string | undefined
): Promise<ReleaseResult> {
  await requireUnchangedVersion(ports, request.workerName, previous);
  const versionId = await ship(ports, request, upload, previous);
  ports.log(`Version ${versionId} is live; smoke-checking.`);
  const failed = await smokeCheck(ports, request.healthUrls);
  if (failed.length === 0) {
    return { versionId, previousVersionId: previous, mode: upload.mode };
  }
  if (previous === undefined) {
    throw new Error(
      `${failed.join(', ')} did not answer ok, and there is no earlier version to roll back to`
    );
  }
  await deployVersion(ports, {
    workerName: request.workerName,
    versionId: previous,
    message: `rollback: ${request.message} failed its smoke check`,
    previous: versionId,
  });
  throw new Error(
    `${failed.join(', ')} did not answer ok after version ${versionId}; rolled back to ${previous}`
  );
}

/** Uploads, deploys at 100%, smoke-checks, and rolls back on failure. */
export async function releaseWorker(
  ports: ReleasePorts,
  request: ReleaseRequest
): Promise<ReleaseResult> {
  const previous = await currentVersionId(ports, request.workerName);
  const upload = await uploadVersion(ports, request);
  return goLive(ports, request, upload, previous);
}
