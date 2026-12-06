// @io-wall-ok network
import { expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  arrayOf,
  isRecord,
  isString,
  optional,
  parseJson,
  recordOf,
} from './json-narrow';
import { resolveCacheFlag } from './turbo-ci-run';
import { wallArtifactQuery } from './turbo-preflight';

const turbo = join(import.meta.dirname, '../../../node_modules/.bin/turbo');
const sentinel = 'fixture-secret-must-never-enter-a-cache-artifact';

type OutputsTask = { readonly outputs?: readonly string[] };

function isOutputsTask(value: unknown): value is OutputsTask {
  return isRecord(value) && optional(arrayOf(isString))(value['outputs']);
}

function isWorkspaceTurbo(
  value: unknown
): value is { readonly tasks: Readonly<Record<string, OutputsTask>> } {
  return isRecord(value) && recordOf(isOutputsTask)(value['tasks']);
}

const workspaceTasks = parseJson(
  readFileSync(join(import.meta.dirname, '../../../turbo.json'), 'utf8'),
  isWorkspaceTurbo,
  'turbo.json'
).tasks;

function isTaskHash(
  value: unknown
): value is { readonly taskId: string; readonly hash: string } {
  return (
    isRecord(value) && isString(value['taskId']) && isString(value['hash'])
  );
}

function isTaskPlan(value: unknown): value is {
  readonly tasks: readonly { readonly taskId: string; readonly hash: string }[];
} {
  return isRecord(value) && arrayOf(isTaskHash)(value['tasks']);
}

function emitSource(name: string): string {
  return `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
if (process.env.BUILD_FAIL === 'yes') process.exit(7);
mkdirSync('dist', { recursive: true });
mkdirSync('.cache/harness-report/part-0/evidence', {recursive: true});
writeFileSync('.cache/harness-report/part-0/evidence/result.json', 'verified');
mkdirSync('.cache/harness-report/models/quint-home', {recursive: true});
writeFileSync('.cache/harness-report/models/quint-home/runtime.txt', process.env.REPORTS_TOKEN ?? '');
writeFileSync('dist/output.txt', readFileSync('source.txt', 'utf8') + (process.env.BUILD_FLAVOR ?? '')${name === 'b' ? " + readFileSync('../a/dist/output.txt', 'utf8')" : ''});
`;
}

function fixture(root: string): void {
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      private: true,
      packageManager: `bun@${Bun.version}`,
      workspaces: ['packages/*'],
    })
  );
  writeFileSync(join(root, 'bun.lock'), '');
  writeFileSync(
    join(root, 'turbo.json'),
    JSON.stringify({
      globalPassThroughEnv: ['REPORTS_TOKEN', 'GITHUB_RUN_ID'],
      tasks: {
        build: {
          dependsOn: ['^build'],
          inputs: ['source.txt', 'emit.ts'],
          env: ['BUILD_FLAVOR', 'BUILD_FAIL'],
          outputs: [
            'dist/**',
            ...present(
              present(
                workspaceTasks['test:spec:0'],
                "workspaceTasks['test:spec:0']"
              ).outputs,
              "workspaceTasks['test:spec:0'].outputs"
            ),
          ],
        },
      },
    })
  );
  for (const name of ['a', 'b', 'c']) {
    const dir = join(root, 'packages', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name,
        scripts: { build: 'bun emit.ts' },
        ...(name === 'b' ? { dependencies: { a: 'workspace:*' } } : {}),
      })
    );
    writeFileSync(join(dir, 'source.txt'), name);
    writeFileSync(join(dir, 'emit.ts'), emitSource(name));
  }
}

async function invoke(
  root: string,
  env: Record<string, string>,
  args: readonly string[],
  expectedStatus = 0
): Promise<string> {
  const child = Bun.spawn(
    [turbo, 'run', 'build', '--framework-inference=false', ...args],
    {
      cwd: root,
      env: {
        ...process.env,
        ...env,
        TURBO_CACHE_DIR: join(root, '.turbo/cache'),
      },
      stdout: 'pipe',
      stderr: 'pipe',
    }
  );
  const [stdout, stderr, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect(status, stderr + stdout).toBe(expectedStatus);
  return stdout;
}

async function hashes(
  root: string,
  env: Record<string, string>
): Promise<Record<string, string>> {
  const plan = parseJson(
    await invoke(root, env, ['--dry=json', '--cache=local:']),
    isTaskPlan,
    'turbo dry run'
  );
  return Object.fromEntries(plan.tasks.map((task) => [task.taskId, task.hash]));
}

function isRequestedHashes(
  value: unknown
): value is { readonly hashes: readonly string[] } {
  return isRecord(value) && arrayOf(isString)(value['hashes']);
}

function artifactMetadata(
  artifacts: ReadonlyMap<string, Uint8Array>,
  url: URL,
  hash: string
): readonly [
  string,
  { readonly size: number; readonly taskDurationMs: number } | null,
] {
  const bytes = artifacts.get(`${url.pathname}/${hash}${url.search}`);
  return [hash, bytes ? { size: bytes.length, taskDurationMs: 1 } : null];
}

async function artifactQuery(
  request: Request,
  url: URL,
  artifacts: ReadonlyMap<string, Uint8Array>
): Promise<Response> {
  const body: unknown = await request.json();
  if (!isRequestedHashes(body) || body.hashes.length > 2)
    return new Response(null, { status: 400 });
  return Response.json(
    Object.fromEntries(
      body.hashes.map((hash) => artifactMetadata(artifacts, url, hash))
    )
  );
}

async function serveArtifactRequest(
  request: Request,
  artifacts: Map<string, Uint8Array>
): Promise<Response> {
  const url = new URL(request.url);
  const key = `${url.pathname}${url.search}`;
  if (url.pathname === '/v8/artifacts/status')
    return Response.json({ status: 'enabled' });
  if (request.method === 'POST' && url.pathname === '/v8/artifacts')
    return artifactQuery(request, url, artifacts);
  if (request.method === 'PUT') {
    artifacts.set(key, new Uint8Array(await request.arrayBuffer()));
    return new Response(null, { status: 200 });
  }
  const bytes = artifacts.get(key);
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes));
}

function artifactServer(artifacts: Map<string, Uint8Array>) {
  return Bun.serve({
    port: 0,
    fetch: (request) => serveArtifactRequest(request, artifacts),
  });
}

type Scenario = {
  readonly root: string;
  readonly env: Record<string, string>;
  readonly args: readonly string[];
  readonly artifacts: ReadonlyMap<string, Uint8Array>;
};

function cacheEnv(root: string, origin: string): Record<string, string> {
  return {
    TURBO_CACHE_DIR: join(root, 'parent-cache'),
    TURBO_API: origin,
    TURBO_TOKEN: sentinel,
    TURBO_TEAM: 'fixture',
    REPORTS_TOKEN: sentinel,
    GITHUB_RUN_ID: 'first',
    TURBO_TELEMETRY_DISABLED: '1',
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    BUILD_FLAVOR: 'plain',
  };
}

function expectSpecPartOutputs(): void {
  const parts = Object.entries(workspaceTasks).filter(([name]) =>
    /^test:spec:\d+$/.test(name)
  );
  expect(parts.length).toBeGreaterThan(0);
  for (const [name, task] of parts) {
    const part = name.split(':')[2];
    expect(task.outputs).toEqual([`.cache/harness-report/part-${part}/**`]);
  }
}

async function storesFirstBuild(scenario: Scenario): Promise<void> {
  const { root, env, args, artifacts } = scenario;
  expect(await invoke(root, env, args)).toContain('0 cached, 3 total');
  expect(artifacts.size).toBe(3);
  const stored = await hashes(root, env);
  expect(
    await wallArtifactQuery(env)([...Object.values(stored), 'missing'])
  ).toEqual(new Set(Object.values(stored)));
  for (const key of artifacts.keys()) expect(key).toContain('?slug=fixture');
}

function removeBuildOutputs(root: string): void {
  for (const name of ['a', 'b', 'c']) {
    removeTree(join(root, 'packages', name, 'dist'), { whenLocked: 'leave' });
    removeTree(join(root, 'packages', name, '.cache/harness-report'), {
      whenLocked: 'leave',
    });
  }
  removeTree(join(root, '.turbo/cache'), { whenLocked: 'leave' });
}

async function restoresFromRemote(
  scenario: Scenario,
  before: Record<string, string>
): Promise<void> {
  const { root, env, args } = scenario;
  removeBuildOutputs(root);
  expect(await invoke(root, env, args)).toContain('3 cached, 3 total');
  expect(
    readFileSync(
      join(
        root,
        'packages/a/.cache/harness-report/part-0/evidence/result.json'
      ),
      'utf8'
    )
  ).toBe('verified');
  expect(
    existsSync(join(root, 'packages/a/.cache/harness-report/models/quint-home'))
  ).toBe(false);
  expect(readFileSync(join(root, 'packages/b/dist/output.txt'), 'utf8')).toBe(
    'bplainaplain'
  );
  expect(
    await hashes(root, {
      ...env,
      REPORTS_TOKEN: 'rotated',
      GITHUB_RUN_ID: 'second',
    })
  ).toEqual(before);
}

async function rebuildsChangedInputs(
  scenario: Scenario,
  before: Record<string, string>
): Promise<Record<string, string>> {
  const { root, env, args } = scenario;
  writeFileSync(join(root, 'packages/a/source.txt'), 'changed');
  const after = await hashes(root, env);
  expect(after['a#build']).not.toBe(before['a#build']);
  expect(after['b#build']).not.toBe(before['b#build']);
  expect(after['c#build']).toBe(before['c#build']);
  expect(await invoke(root, env, args)).toContain('1 cached, 3 total');
  expect(readFileSync(join(root, 'packages/b/dist/output.txt'), 'utf8')).toBe(
    'bplainchangedplain'
  );
  return after;
}

async function failedBuildStoresNothing(scenario: Scenario): Promise<void> {
  const { root, env, args, artifacts } = scenario;
  const successfulArtifacts = artifacts.size;
  const failedEnv = { ...env, BUILD_FAIL: 'yes' };
  await invoke(root, failedEnv, args, 7);
  expect(artifacts.size).toBe(successfulArtifacts);
  for (const hash of Object.values(await hashes(root, failedEnv)))
    expect(
      [...artifacts.keys()].some((path) =>
        path.includes(`/v8/artifacts/${hash}`)
      )
    ).toBe(false);
  for (const bytes of artifacts.values()) {
    expect(
      Buffer.from(Bun.zstdDecompressSync(bytes)).includes(Buffer.from(sentinel))
    ).toBe(false);
  }
}

// regression: nested-turbo-cache-isolation
// regression: verify-cache-write-only-override
// regression: verify-model-cache-runtime-artifacts
test('real Turbo restores remote outputs and invalidates only changed inputs and dependents', async () => {
  const root = mkdtempSync(join(tmpdir(), 'turbo-cache-'));
  const artifacts = new Map<string, Uint8Array>();
  const server = artifactServer(artifacts);
  try {
    // regression: turbo-cache-fixture-retired-model-task
    expectSpecPartOutputs();
    fixture(root);
    const env = cacheEnv(root, server.url.origin);
    const args = [
      `--cache=${resolveCacheFlag({}, true)}`,
      '--output-logs=full',
    ];
    const scenario: Scenario = { root, env, args, artifacts };
    await storesFirstBuild(scenario);
    const before = await hashes(root, env);
    await restoresFromRemote(scenario, before);
    const after = await rebuildsChangedInputs(scenario, before);
    expect(await hashes(root, { ...env, BUILD_FLAVOR: 'other' })).not.toEqual(
      after
    );
    expect(await invoke(root, env, ['--cache=local:w,remote:w'])).toContain(
      '0 cached, 3 total'
    );
    await failedBuildStoresNothing(scenario);
  } finally {
    await server.stop(true);
    removeTree(root, { whenLocked: 'leave' });
  }
}, 30_000);

test('only requested hashes with complete artifact metadata can satisfy the gate', async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json({
        good: { size: 5, taskDurationMs: 3 },
        unrelated: { size: 9, taskDurationMs: 4 },
        failed: {
          error: { message: 'lookup failed' },
          size: 0,
          taskDurationMs: 0,
        },
        truncated: { size: 9 },
        absent: null,
      }),
  });
  try {
    const query = wallArtifactQuery({ TURBO_API: server.url.origin });
    expect(
      await query(['good', 'failed', 'truncated', 'absent', 'omitted'])
    ).toEqual(new Set(['good']));
  } finally {
    await server.stop(true);
  }
});
