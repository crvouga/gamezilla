import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readRootTurbo, readTurboTasks } from './turbo-config';
import { NIGHTLY_SUITES } from './verify-profile';

const root = join(import.meta.dirname, '../../..');

// regression: nightly-random-missing-conftest
// regression: nightly-random-missing-opentofu
test.each(['conftest', 'opentofu'])(
  'the random suite installs %s for policy properties',
  (tool) => {
    const workflow = Bun.YAML.parse(
      readFileSync(join(root, '.github/workflows/verify-nightly.yml'), 'utf8')
    );
    expect(workflow).toMatchObject({
      jobs: {
        'verify-nightly-random': {
          steps: expect.arrayContaining([
            expect.objectContaining({
              uses: './.github/actions/setup',
              with: expect.objectContaining({
                tools: expect.stringMatching(
                  new RegExp('(?:^|\\s)' + tool + '(?:\\s|$)')
                ),
              }),
            }),
          ]),
        },
      },
    });
  }
);

// regression: nightly-random-nested-worker-contention
test('randomized suites own the runner one worker pool at a time', () => {
  const workflow = Bun.YAML.parse(
    readFileSync(join(root, '.github/workflows/verify-nightly.yml'), 'utf8')
  ) as {
    jobs: Record<
      string,
      { steps: { name?: string; env?: Record<string, string> }[] }
    >;
  };
  const random = workflow.jobs['verify-nightly-random']!.steps.find(
    (step) => step.name === 'verify-nightly:random'
  );
  expect(random?.env?.['TURBO_CONCURRENCY']).toBe('1');
  expect(random?.env?.['PBT_CONCURRENCY']).toBe('1');
});

// regression: nightly-visual-queued-partitions
// regression: nightly-gate-two-runner-deadline
// regression: nightly-gate-serial-task-execution
// regression: nightly-matrices-block-production-startup
test('a full Nightly leaves at least six account runners for Release and pull requests', () => {
  const { jobs } = Bun.YAML.parse(
    readFileSync(join(root, '.github/workflows/verify-nightly.yml'), 'utf8')
  ) as {
    jobs: Record<
      string,
      {
        strategy: { 'max-parallel': number; matrix: { shard: number[] } };
        needs: string[] | string;
        if: string;
      }
    > & {
      'verify-nightly-gate': { with: { shards: number } };
    };
  };
  const admission = 'verify-nightly-admission';
  const early = jobs['verify-nightly-visual']!;
  expect(early.needs).toBe(admission);
  expect(early.strategy.matrix.shard).toEqual([1, 8]);
  expect(early.strategy['max-parallel']).toBe(2);
  const released = new Map<string, number>();
  for (const id of Object.keys(jobs)) {
    if (!id.startsWith('verify-nightly-visual-')) continue;
    const job = jobs[id]!;
    const [first, suite] = job.needs;
    expect(job.needs).toHaveLength(2);
    expect(first).toBe(admission);
    expect(job.if).toContain('!cancelled()');
    expect(job.if).toContain(
      "needs.verify-nightly-admission.result == 'success'"
    );
    expect(job.if).toContain(early.if.slice(4, -3).trim());
    const parallel = job.strategy['max-parallel'];
    expect(parallel).toBeGreaterThan(0);
    expect(parallel).toBeLessThanOrEqual(2);
    released.set(suite!, (released.get(suite!) ?? 0) + parallel);
  }
  expect([...released.keys()].sort()).toEqual([
    'verify-nightly-browser',
    'verify-nightly-performance',
    'verify-nightly-random',
  ]);
  const maximum =
    jobs['verify-nightly-gate'].with.shards +
    early.strategy['max-parallel'] +
    Math.max(1, released.get('verify-nightly-performance')!) +
    Math.max(
      jobs['verify-nightly-random']!.strategy['max-parallel'],
      released.get('verify-nightly-random')!
    ) +
    Math.max(
      NIGHTLY_SUITES.browser.shards,
      released.get('verify-nightly-browser')!
    ) +
    1; // coverage
  expect(maximum).toBeLessThanOrEqual(14);
  expect(jobs['verify-nightly-gate'].with).toMatchObject({
    concurrency: 3,
    shards: 5,
  });
});

// regression: verify-cache-write-only-override
test('Verification enforces read/write after secrets injection', () => {
  const workflow = readFileSync(
    join(root, '.github/workflows/verify-full.yml'),
    'utf8'
  );
  expect(workflow).toContain(
    'secrets-run.ts --fixture -- env TURBO_CACHE=local:rw,remote:rw TURBO_CONCURRENCY='
  );
});

// regression: ci-provider-api-dependency-cache-ref
// regression: windows-dependency-tree-cache-eperm
// regression: mise-action-upgrade-stale-version-contract
test('workspace jobs install frozen dependencies and never archives the linked trees', () => {
  const source = readFileSync(
    join(root, '.github/actions/setup/action.yml'),
    'utf8'
  );
  const setup = Bun.YAML.parse(source) as {
    runs: {
      steps: {
        name?: string;
        if?: string;
        uses?: string;
        run?: string;
        with?: Record<string, string>;
      }[];
    };
  };
  const steps = setup.runs.steps;
  const install = steps.findIndex(
    (step) => step.run === 'bun install --frozen-lockfile'
  );
  expect(install).toBeGreaterThan(-1);
  expect(steps[install]!.if).toBe("inputs.workspace == 'true'");
  expect(source).toMatch(/uses: jdx\/mise-action@[0-9a-f]{40} # v5\./);
  // No cache key depends on the ref.
  for (const step of steps)
    expect(step.with?.['key'] ?? '').not.toMatch(
      /github\.(ref|head_ref|base_ref)|GITHUB_REF/
    );
  // bun links packages into node_modules; an archive of those links did not
  // survive Windows (Git's tar restored them unreadable, EPERM), so no OS
  // caches the trees and every run links them from bun's own cache.
  expect(
    steps.filter(
      (step) =>
        step.uses?.startsWith('actions/cache') &&
        step.with?.['path']?.includes('node_modules')
    )
  ).toEqual([]);
});

// regression: windows-ci-installs-agent-tools
test('setup never installs the laptop-only coding-agent tools or Swift', () => {
  const source = readFileSync(
    join(root, '.github/actions/setup/action.yml'),
    'utf8'
  );
  const mise = readFileSync(join(root, 'mise.toml'), 'utf8');
  const disabled = /MISE_DISABLE_TOOLS=([^"\s]+)/.exec(source)?.[1];
  expect(disabled?.split(',')).toEqual([
    'pipx:graphifyy',
    'pipx:serena-agent',
    'swift',
  ]);
  // Each names a tool mise.toml pins, quoted or bare.
  for (const tool of disabled!.split(','))
    expect(
      mise.includes(`"${tool}"`) || new RegExp(`^${tool} = `, 'm').test(mise)
    ).toBe(true);
});

test('setup installs with no secret in the environment, restoring generation from a GitHub cache', () => {
  const setup = Bun.YAML.parse(
    readFileSync(join(root, '.github/actions/setup/action.yml'), 'utf8')
  ) as {
    runs: {
      steps: {
        uses?: string;
        run?: string;
        if?: string;
        env?: Record<string, string>;
        with?: Record<string, string>;
      }[];
    };
  };
  const steps = setup.runs.steps;
  const restore = steps.findIndex(
    (step) =>
      step.uses?.startsWith('actions/cache/restore') &&
      step.with?.['path'] === '.cache/setup-generation'
  );
  const install = steps.findIndex(
    (step) => step.run === 'bun install --frozen-lockfile'
  );
  const save = steps.findIndex(
    (step) =>
      step.uses?.startsWith('actions/cache/save') &&
      step.with?.['path'] === '.cache/setup-generation'
  );
  const inject = steps.findIndex(
    (step) => step.uses === './.github/actions/secrets-auth'
  );
  // Dependency install scripts and the postinstall generation run before any
  // secret is in the environment, so they never see a credential; secrets
  // come in only after the install.
  expect(inject).toBeGreaterThan(-1);
  expect(inject).toBeGreaterThan(save);
  expect(steps[inject]!.if).toBe(
    "inputs.workspace == 'true' && inputs.secrets-environment != ''"
  );
  // Without TURBO_TOKEN the install's generation keeps the GitHub cache.
  expect(restore).toBeGreaterThan(-1);
  expect(restore).toBeLessThan(install);
  expect(save).toBeGreaterThan(install);
  expect(steps[restore]!.if).toBe("inputs.workspace == 'true'");
  expect(steps[install]!.env?.['TURBO_CACHE_DIR']).toBe(
    '.cache/setup-generation'
  );
  expect(steps[install]!.if).toBe("inputs.workspace == 'true'");
  expect(steps[save]!.if).toBe(
    "inputs.workspace == 'true' && github.ref == 'refs/heads/main' && steps.generation.outputs.cache-hit != 'true'"
  );
});

// regression: verify-pr-saves-bun-download-cache
test('only main saves bun download cache, after the install', () => {
  const setup = Bun.YAML.parse(
    readFileSync(join(root, '.github/actions/setup/action.yml'), 'utf8')
  ) as {
    runs: {
      steps: {
        id?: string;
        uses?: string;
        run?: string;
        if?: string;
        with?: Record<string, string>;
      }[];
    };
  };
  const steps = setup.runs.steps;
  const bunCache = steps.filter(
    (step) => step.with?.['path'] === '~/.bun/install/cache'
  );
  // `actions/cache` saves in its post step on every ref, pull requests
  // included, so the required check waits for a ~530 MB upload.
  expect(
    bunCache.map((step) => step.uses?.replace(/@.*/, '')).toSorted()
  ).toEqual(['actions/cache/restore', 'actions/cache/save']);
  const restore = steps.findIndex(
    (step) =>
      step.uses?.startsWith('actions/cache/restore@') &&
      step.with?.['path'] === '~/.bun/install/cache'
  );
  const install = steps.findIndex(
    (step) => step.run === 'bun install --frozen-lockfile'
  );
  const save = steps.findIndex(
    (step) =>
      step.uses?.startsWith('actions/cache/save@') &&
      step.with?.['path'] === '~/.bun/install/cache'
  );
  expect(restore).toBeLessThan(install);
  expect(save).toBeGreaterThan(install);
  expect(steps[save]!.if).toBe(
    `inputs.workspace == 'true' && github.ref == 'refs/heads/main' && steps.${steps[restore]!.id}.outputs.cache-hit != 'true'`
  );
  expect(steps[save]!.with?.['key']).toBe(
    `\${{ steps.${steps[restore]!.id}.outputs.cache-primary-key }}`
  );
});

test('every job that injects secrets does it in setup, after the install', () => {
  for (const file of [
    'deploy.yml',
    'health.yml',
    'populate.yml',
    'verify-full.yml',
    'verify-nightly.yml',
    'verify-pr.yml',
  ]) {
    const text = readFileSync(join(root, '.github/workflows', file), 'utf8');
    expect(text).not.toContain('uses: ./.github/actions/secrets-auth');
  }
});

// regression: turbo-build-unhashed-inputs
test('build hashes its toolchain, shared compiler configs and output-affecting env', () => {
  const tasks = readTurboTasks(root);
  const build = tasks['build']!;
  const offlineShell = tasks['@apps/product-ts#verify:worker-retirement']!;
  expect(readRootTurbo(root).globalDependencies).toContain('mise.toml');
  // Vite embeds the entire public env object for import.meta.env reads.
  for (const name of ['VITE_*', 'ANALYZE']) {
    expect(build.env).toContain(name);
  }
  for (const file of [
    'package.json',
    'lingui.config.ts',
    'lingui.solid.config.ts',
  ]) {
    expect(build.inputs).toContain(`$TURBO_ROOT$/${file}`);
  }
  for (const input of ['**/*.po', '**/*.mts', '.env.local']) {
    expect(build.inputs).toContain(input);
  }
  expect(offlineShell.dependsOn).toContain('@apps/product-ts#build');
  expect(offlineShell.inputs).not.toContain('dist/**');
});

const WORKFLOW_FILES = [
  'deploy.yml',
  'health.yml',
  'populate.yml',
  'verify-full.yml',
  'verify-nightly.yml',
  'verify-pr.yml',
];

/** Every env name a task's `env` hashes, from the root and package configs. */
function hashedEnvNames(): Set<string> {
  const names = new Set<string>();
  const configs = [
    join(root, 'turbo.json'),
    ...['apps', 'libs', 'pkgs'].flatMap((group) =>
      readdirSync(join(root, group)).map((name) =>
        join(root, group, name, 'turbo.json')
      )
    ),
  ];
  for (const path of configs) {
    if (!existsSync(path)) continue;
    const turbo = JSON.parse(readFileSync(path, 'utf8')) as {
      tasks?: Record<string, { env?: string[] }>;
    };
    for (const task of Object.values(turbo.tasks ?? {}))
      for (const name of task.env ?? []) names.add(name);
  }
  return names;
}

test('no workflow bypasses, redirects or narrows the Turbo remote cache', () => {
  for (const file of WORKFLOW_FILES) {
    const text = readFileSync(join(root, '.github/workflows', file), 'utf8');
    // `turbo-ci-run.ts` pins the Vercel remote and its team, and runs every
    // task read-write: a workflow flag or variable would fork the cache.
    expect(text, file).not.toMatch(
      /--force|--no-cache|TURBO_FORCE|TURBO_API|TURBO_TEAM|TURBO_REMOTE_ONLY/
    );
    for (const match of text.matchAll(/TURBO_CACHE=(\S+)/g))
      expect(match[1], file).toBe('local:rw,remote:rw');
  }
});

// A task hashes the env it names, so a variable one workflow sets and another
// does not gives the same work two cache keys. The names below are the ones
// that differ on purpose: the pull request's commit range and the profile
// that sets the verification depth.
test('a workflow sets no hashed env except the pull request range and the profile', () => {
  const hashed = [...hashedEnvNames()];
  const matches = (name: string) =>
    hashed.some((entry) =>
      entry.endsWith('*') ? name.startsWith(entry.slice(0, -1)) : entry === name
    );
  for (const file of WORKFLOW_FILES) {
    const workflow = Bun.YAML.parse(
      readFileSync(join(root, '.github/workflows', file), 'utf8')
    ) as { env?: Record<string, unknown> };
    expect(Object.keys(workflow.env ?? {}).filter(matches), file).toEqual(
      file === 'verify-pr.yml' || file === 'verify-full.yml'
        ? ['PR_BASE', 'PR_HEAD', 'VERIFY_PROFILE']
        : file === 'verify-nightly.yml'
          ? ['VERIFY_PROFILE']
          : []
    );
  }
});
