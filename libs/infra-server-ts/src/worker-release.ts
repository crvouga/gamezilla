import { smokeCheck } from './release-health';
import {
  type Guard,
  list,
  num,
  parseShape,
  shape,
  text,
} from './wire-shape.ts';

export type WranglerResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly output: readonly Readonly<Record<string, unknown>>[];
};

export type ReleasePorts = {
  readonly wrangler: (args: readonly string[]) => Promise<WranglerResult>;
  readonly probe: (url: string, timeoutMs: number) => Promise<boolean>;
  readonly sleep: (ms: number) => Promise<void>;
  readonly log: (line: string) => void;
};

export type ReleaseRequest = {
  readonly workerName: string;
  readonly config: string;
  readonly secretsFile?: string;
  readonly message: string;
  readonly healthUrls: readonly string[];
  readonly route?: ReleaseRoute;
};

export type ReleaseRoute = {
  readonly check: () => Promise<void>;
  readonly point: () => Promise<void>;
};

export type ReleaseResult = {
  readonly versionId: string;
  readonly previousVersionId: string | undefined;
  readonly mode: 'version' | 'migration';
};

const PENDING_MIGRATION = /pending Durable Object migration/i;
const VERSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Traffic = { readonly version_id: string; readonly percentage: number };
type Deployment = { readonly versions: readonly Traffic[] };

const isDeploymentStatus: Guard<Deployment> = shape({
  versions: list(shape({ version_id: text, percentage: num })),
});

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

function liveVersion(deployment: Deployment): string | undefined {
  const top = [...deployment.versions].sort(
    (a, b) => b.percentage - a.percentage
  )[0];
  return top?.version_id;
}

function parseJson<T>(label: string, text: string, guard: Guard<T>): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`wrangler ${label} printed no JSON: ${text.slice(0, 200)}`);
  }
  return parseShape(guard, parsed, `wrangler ${label} output`);
}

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
  return liveVersion(
    parseJson('deployments status', result.stdout, isDeploymentStatus)
  );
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

export type Upload =
  | { readonly mode: 'version'; readonly versionId: string }
  | { readonly mode: 'migration' };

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

export async function goLive(
  ports: ReleasePorts,
  request: ReleaseRequest,
  upload: Upload,
  previous: string | undefined
): Promise<ReleaseResult> {
  await requireUnchangedVersion(ports, request.workerName, previous);
  await request.route?.check();
  const versionId = await ship(ports, request, upload, previous);
  await request.route?.point();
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
  const recoveryFailed = await smokeCheck(ports, request.healthUrls);
  if (recoveryFailed.length > 0) {
    throw new Error(
      `version ${versionId} failed its smoke check; rollback to ${previous} did not restore health: ${recoveryFailed.join(', ')}`
    );
  }
  throw new Error(
    `${failed.join(', ')} did not answer ok after version ${versionId}; rolled back to ${previous}; recovery health checks passed`
  );
}

export async function releaseWorker(
  ports: ReleasePorts,
  request: ReleaseRequest
): Promise<ReleaseResult> {
  const previous = await currentVersionId(ports, request.workerName);
  const upload = await uploadVersion(ports, request);
  return goLive(ports, request, upload, previous);
}
