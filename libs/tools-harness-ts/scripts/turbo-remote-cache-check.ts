// @io-wall-ok timers random network filesystem process environment
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TURBO_API, TURBO_TEAM } from '@libs/secrets-shared-ts/turbo-token';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { artifactUrl, retryRateLimited } from './turbo-preflight';

export type Check = {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
};

export type RemoteCacheConfig = {
  readonly apiUrl?: string;
  readonly teamSlug?: string;
};

export const PROBE_TASK = '//#task:tokens:generate';

const PROBE_BODY = 'turbo remote cache check';

export function configChecks(
  env: NodeJS.ProcessEnv,
  remoteCache: RemoteCacheConfig
): Check[] {
  const checks: Check[] = [];
  const token = env['TURBO_TOKEN']?.trim() ?? '';
  checks.push({
    name: 'TURBO_TOKEN',
    ok: token !== '',
    detail:
      token !== ''
        ? 'present'
        : 'missing: run `bun run secrets:pull`, or `bun run secrets:turbo-token` to mint one',
  });
  checks.push(
    pinned('turbo.json remoteCache.teamSlug', remoteCache.teamSlug, TURBO_TEAM),
    pinned('turbo.json remoteCache.apiUrl', remoteCache.apiUrl, TURBO_API)
  );
  checks.push(
    notOverridden(env, 'TURBO_TEAM', remoteCache.teamSlug ?? TURBO_TEAM),
    notOverridden(env, 'TURBO_API', remoteCache.apiUrl ?? TURBO_API)
  );
  const cache = env['TURBO_CACHE']?.trim() ?? '';
  checks.push({
    name: 'TURBO_CACHE',
    ok: cache === '' || /\bremote:/.test(cache),
    detail:
      cache === ''
        ? 'unset (turbo default: local and remote)'
        : /\bremote:/.test(cache)
          ? cache
          : `${cache} leaves the remote cache out`,
  });
  return checks;
}

function pinned(
  name: string,
  actual: string | undefined,
  expected: string
): Check {
  return {
    name,
    ok: actual === expected,
    detail:
      actual === expected
        ? expected
        : `${actual ?? 'unset'}, but @libs/secrets-shared-ts/turbo-token pins ${expected}`,
  };
}

function notOverridden(
  env: NodeJS.ProcessEnv,
  key: 'TURBO_TEAM' | 'TURBO_API',
  configured: string
): Check {
  const value = env[key]?.trim() ?? '';
  return {
    name: `${key} env`,
    ok: value === '' || value === configured,
    detail:
      value === ''
        ? 'unset (turbo.json applies)'
        : value === configured
          ? value
          : `${value} overrides turbo.json's ${configured} for every bare \`turbo run\`; ` +
            'delete it from Infisical (a local .turbo/config.json teamId can hide this)',
  };
}

export type HttpResponse = { readonly status: number; readonly body: string };
export type Http = (
  url: string,
  init: { readonly method: string; readonly body?: string }
) => Promise<HttpResponse>;

export async function statusCheck(
  http: Http,
  api: string,
  team: string
): Promise<Check> {
  const url = `${api.replace(/\/+$/, '')}/v8/artifacts/status?slug=${encodeURIComponent(team)}`;
  const res = await http(url, { method: 'GET' });
  const status = parseStatus(res.body);
  return {
    name: 'token accepted',
    ok: res.status === 200 && status === 'enabled',
    detail:
      res.status === 200
        ? `remote cache ${status ?? 'status unknown'} for ${team}`
        : `HTTP ${String(res.status)} for ${team}: the token is not scoped to the team, revoked or expired ` +
          '(`bun run secrets:turbo-token` rotates it)',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(
  record: Record<string, unknown>,
  key: string
): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function parseStatus(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body);
    return isRecord(parsed) ? (stringField(parsed, 'status') ?? null) : null;
  } catch (error) {
    return parseFailure(error);
  }
}

function parseFailure(error: unknown): null {
  if (error instanceof SyntaxError) return null;
  throw error;
}

export async function roundTripCheck(
  http: Http,
  api: string,
  team: string,
  hash: string
): Promise<Check> {
  const url = artifactUrl(api, team, hash);
  const put = await http(url, { method: 'PUT', body: PROBE_BODY });
  if (put.status < 200 || put.status >= 300) {
    return {
      name: 'write and read back',
      ok: false,
      detail: `PUT HTTP ${String(put.status)}: the token can read but not write`,
    };
  }
  const get = await http(url, { method: 'GET' });
  const ok = get.status === 200 && get.body === PROBE_BODY;
  return {
    name: 'write and read back',
    ok,
    detail: ok
      ? `artifact ${hash} stored and fetched`
      : `GET HTTP ${String(get.status)}: the uploaded artifact did not come back`,
  };
}

export function turboProbeCheck(result: {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}): Check {
  const name = 'turbo reads the remote cache';
  const warning = result.stderr
    .split('\n')
    .find(
      (line) => /remote cach/i.test(line) && /warn|error|disabl/i.test(line)
    );
  if (warning !== undefined) return { name, ok: false, detail: warning.trim() };
  if (result.exitCode !== 0) {
    return {
      name,
      ok: false,
      detail: `turbo exited ${String(result.exitCode)}: ${result.stderr.trim().split('\n').at(-1) ?? ''}`,
    };
  }
  const task = findProbeTask(result.stdout);
  if (task === undefined) {
    return {
      name,
      ok: false,
      detail: `${PROBE_TASK} missing from the dry run`,
    };
  }
  return {
    name,
    ok: true,
    detail:
      task.cacheStatus === 'HIT'
        ? `${PROBE_TASK} is a hit (${task.cacheSource ?? 'unknown source'})`
        : `${PROBE_TASK} is a miss (not built with these inputs yet); no remote error`,
  };
}

type ProbeTask = {
  readonly cacheStatus: string | undefined;
  readonly cacheSource: string | undefined;
};

function findProbeTask(stdout: string): ProbeTask | undefined {
  const parsed: unknown = JSON.parse(stdout);
  const tasks: unknown = isRecord(parsed) ? parsed['tasks'] : undefined;
  if (!Array.isArray(tasks)) return undefined;
  const task: unknown = tasks.find(
    (candidate) => isRecord(candidate) && candidate['taskId'] === PROBE_TASK
  );
  if (!isRecord(task)) return undefined;
  const cache = isRecord(task['cache']) ? task['cache'] : {};
  return {
    cacheStatus: stringField(cache, 'status'),
    cacheSource: stringField(cache, 'source'),
  };
}

export function formatChecks(checks: readonly Check[]): string {
  return checks
    .map((check) => `${check.ok ? '✓' : '✗'} ${check.name}: ${check.detail}`)
    .join('\n');
}

const REQUEST_TIMEOUT_MS = 15_000;

function wallHttp(token: string): Http {
  return async (url, init) => {
    const res = await retryRateLimited(() =>
      fetch(url, {
        method: init.method,
        headers: { Authorization: `Bearer ${token}` },
        ...(init.body === undefined
          ? {}
          : {
              body: new Blob([init.body], { type: 'application/octet-stream' }),
            }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    );
    return { status: res.status, body: await res.text() };
  };
}

function randomHash(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function runTurboProbe(repoRoot: string): Check {
  const cacheDir = mkdtempSync(join(tmpdir(), 'turbo-remote-cache-check-'));
  try {
    const result = spawnSync(
      'turbo',
      ['run', PROBE_TASK, '--dry=json', '--cache=remote:r'],
      {
        cwd: repoRoot,
        env: { ...process.env, TURBO_CACHE_DIR: cacheDir },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      }
    );
    return turboProbeCheck({
      exitCode: result.status ?? 1,
      stdout: result.stdout ?? '',
      stderr: `${result.stderr ?? ''}${result.error === undefined ? '' : String(result.error)}`,
    });
  } finally {
    removeTree(cacheDir, { whenLocked: 'leave' });
  }
}

function remoteCacheOf(turboJson: unknown): RemoteCacheConfig {
  const config =
    isRecord(turboJson) && isRecord(turboJson['remoteCache'])
      ? turboJson['remoteCache']
      : {};
  const apiUrl = stringField(config, 'apiUrl');
  const teamSlug = stringField(config, 'teamSlug');
  return {
    ...(apiUrl === undefined ? {} : { apiUrl }),
    ...(teamSlug === undefined ? {} : { teamSlug }),
  };
}

async function main(): Promise<number> {
  const repoRoot = join(import.meta.dirname, '../../..');
  const turboJson: unknown = JSON.parse(
    readFileSync(join(repoRoot, 'turbo.json'), 'utf8')
  );
  const remoteCache = remoteCacheOf(turboJson);
  const checks = configChecks(process.env, remoteCache);
  const token = process.env['TURBO_TOKEN']?.trim() ?? '';
  if (token !== '') {
    const http = wallHttp(token);
    const api = remoteCache.apiUrl ?? TURBO_API;
    const team = remoteCache.teamSlug ?? TURBO_TEAM;
    const probe = async (
      run: () => Promise<Check>,
      name: string
    ): Promise<Check> =>
      run().catch((error: unknown) => ({
        name,
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      }));
    checks.push(
      await probe(() => statusCheck(http, api, team), 'token accepted')
    );
    checks.push(
      await probe(
        () => roundTripCheck(http, api, team, randomHash()),
        'write and read back'
      )
    );
    checks.push(runTurboProbe(repoRoot));
  }
  process.stdout.write(`${formatChecks(checks)}\n`);
  const failed = checks.filter((check) => !check.ok).length;
  process.stdout.write(
    failed === 0
      ? '\nTurborepo remote caching is healthy.\n'
      : `\n${String(failed)} check(s) failed.\n`
  );
  return failed === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(await main());
