// @io-wall-ok timers filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { jsonField } from './json-fields';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export interface RunArtifact {
  readonly id: number;
  readonly name: string;
  readonly expired: boolean;
}

export interface ArtifactsApi {
  readonly list: (runId: string) => Promise<readonly RunArtifact[]>;
  readonly download: (id: number, directory: string) => Promise<void>;
  readonly remove: (id: number) => Promise<void>;
}

const ZIP_READ_ATTEMPTS = 4;

function assertName(name: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))
    throw new Error(`Invalid artifact name: ${JSON.stringify(name)}`);
}

function assertRunId(runId: string): void {
  if (!/^[0-9]+$/.test(runId))
    throw new Error(`Invalid run ID: ${JSON.stringify(runId)}`);
}

async function newestByName(
  api: ArtifactsApi,
  runId: string,
  prefix: string
): Promise<Map<string, RunArtifact>> {
  assertRunId(runId);
  const newest = new Map<string, RunArtifact>();
  for (const artifact of await api.list(runId)) {
    if (artifact.expired || !artifact.name.startsWith(prefix)) continue;
    const seen = newest.get(artifact.name);
    if (!seen || artifact.id > seen.id) newest.set(artifact.name, artifact);
  }
  return newest;
}

function countFiles(directory: string): number {
  try {
    return readdirSync(directory, { recursive: true, withFileTypes: true })
      .length;
  } catch {
    return 0;
  }
}

export async function downloadArtifact(args: {
  readonly api: ArtifactsApi;
  readonly runId: string;
  readonly name: string;
  readonly directory: string;
}): Promise<boolean> {
  const { api, runId, name, directory } = args;
  assertName(name);
  const artifact = (await newestByName(api, runId, name)).get(name);
  if (!artifact) return false;
  mkdirSync(directory, { recursive: true });
  await api.download(artifact.id, directory);
  return true;
}

export async function listArtifacts(args: {
  readonly api: ArtifactsApi;
  readonly runId: string;
  readonly prefix: string;
}): Promise<string[]> {
  const { api, runId, prefix } = args;
  return [...(await newestByName(api, runId, prefix)).keys()].sort();
}

export async function deleteArtifacts(args: {
  readonly api: ArtifactsApi;
  readonly runId: string;
  readonly prefix: string;
}): Promise<number> {
  const { api, runId, prefix } = args;
  assertRunId(runId);
  const doomed = (await api.list(runId)).filter(
    (artifact) => !artifact.expired && artifact.name.startsWith(prefix)
  );
  for (const artifact of doomed) await api.remove(artifact.id);
  return doomed.length;
}

function gh(args: readonly string[]): Buffer {
  const result = spawnSync('gh', args, {
    env: process.env,
    maxBuffer: 1 << 30,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `gh ${args.slice(0, 2).join(' ')} failed: ${result.stderr.toString().trim()}`
    );
  return result.stdout;
}

function isRetryableGatewayFailure(error: unknown): boolean {
  return (
    error instanceof Error && /\bHTTP (?:502|503|504)\b/.test(error.message)
  );
}

export async function readArtifactZip(
  read: () => Buffer,
  sleep: (ms: number) => Promise<unknown> = Bun.sleep
): Promise<Buffer> {
  for (let attempt = 0; attempt < ZIP_READ_ATTEMPTS - 1; attempt++) {
    try {
      return read();
    } catch (error) {
      if (!isRetryableGatewayFailure(error)) throw error;
      await sleep(1000 * 2 ** attempt);
    }
  }
  return read();
}

function repository(env: Readonly<Record<string, string | undefined>>): string {
  return (
    env['GH_REPO']?.trim() ||
    env['GITHUB_REPOSITORY']?.trim() ||
    '{owner}/{repo}'
  );
}

function isRunArtifact(value: unknown): value is RunArtifact {
  return (
    typeof jsonField(value, 'id') === 'number' &&
    typeof jsonField(value, 'name') === 'string' &&
    typeof jsonField(value, 'expired') === 'boolean'
  );
}

function parseRunArtifact(line: string): RunArtifact {
  const value: unknown = JSON.parse(line);
  if (isRunArtifact(value)) return value;
  throw new Error(`Malformed artifact listing: ${line}`);
}

function unzipArtifact(zip: string, directory: string, id: number): void {
  const unzip = spawnSync('unzip', ['-q', '-o', zip, '-d', directory], {
    stdio: 'inherit',
  });
  if (unzip.status !== 0)
    throw new Error(`unzip of artifact ${String(id)} failed`);
}

async function downloadZip(
  repo: string,
  id: number,
  directory: string
): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), 'ci-artifact-'));
  try {
    const zip = join(scratch, 'artifact.zip');
    writeFileSync(
      zip,
      await readArtifactZip(() =>
        gh(['api', `repos/${repo}/actions/artifacts/${String(id)}/zip`])
      )
    );
    unzipArtifact(zip, directory, id);
  } finally {
    removeTree(scratch, { whenLocked: 'leave' });
  }
}

export function githubArtifactsApi(
  env: Readonly<Record<string, string | undefined>> = process.env
): ArtifactsApi {
  const repo = repository(env);
  return {
    list: async (runId) => {
      assertRunId(runId);
      const out = gh([
        'api',
        '--paginate',
        `repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`,
        '--jq',
        '.artifacts[] | {id, name, expired}',
      ]).toString('utf8');
      return out
        .split('\n')
        .filter((line) => line.trim())
        .map(parseRunArtifact);
    },
    download: (id, directory) => downloadZip(repo, id, directory),
    remove: async (id) => {
      gh([
        'api',
        '--method',
        'DELETE',
        `repos/${repo}/actions/artifacts/${String(id)}`,
      ]);
    },
  };
}

function splitRunOption(argv: readonly string[]): {
  readonly runId: string;
  readonly args: readonly string[];
} {
  if (argv[0] !== '--run') {
    return { runId: process.env['GITHUB_RUN_ID'] ?? '', args: argv };
  }
  return { runId: argv[1] ?? '', args: argv.slice(2) };
}

async function downloadOne(
  api: ArtifactsApi,
  runId: string,
  name: string,
  destination: string
): Promise<void> {
  const directory = resolve(destination);
  if (!(await downloadArtifact({ api, runId, name, directory })))
    throw new Error(`No CI artifact ${name} in run ${runId}`);
  printLine(
    `Downloaded CI artifact ${name} (${countFiles(directory)} entries)`
  );
}

async function downloadAll(
  api: ArtifactsApi,
  runId: string,
  prefix: string,
  destination: string
): Promise<void> {
  const names = await listArtifacts({ api, runId, prefix });
  if (!names.length)
    throw new Error(`No ${prefix}* CI artifacts in run ${runId}`);
  const root = resolve(destination);
  for (const name of names)
    await downloadArtifact({
      api,
      runId,
      name,
      directory: join(root, name),
    });
  printLine(`Downloaded ${names.length} CI artifacts: ${names.join(', ')}`);
}

async function deleteByPrefix(
  api: ArtifactsApi,
  runId: string,
  prefix: string
): Promise<void> {
  const count = await deleteArtifacts({ api, runId, prefix });
  printLine(`Deleted ${count} ${prefix}* CI artifacts`);
}

function usageError(): Error {
  return new Error(
    'usage: ci-artifacts.ts [--run <id>] download <name> <dir> | download-all <prefix> <dir> | delete <prefix>'
  );
}

async function main(argv: readonly string[]): Promise<void> {
  const { runId, args } = splitRunOption(argv);
  const [command, target, ...rest] = args;
  if (!target) throw usageError();
  const api = githubArtifactsApi();
  const destination =
    rest.length === 1 ? present(rest[0], 'rest[0]') : undefined;
  if (command === 'download' && destination !== undefined)
    return downloadOne(api, runId, target, destination);
  if (command === 'download-all' && destination !== undefined)
    return downloadAll(api, runId, target, destination);
  if (command === 'delete' && rest.length === 0)
    return deleteByPrefix(api, runId, target);
  throw usageError();
}

if (import.meta.main) await main(process.argv.slice(2));
