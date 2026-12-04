import { expect, test } from 'bun:test';
import {
  catalogBypassViolations,
  forbiddenCommandViolations,
  forbiddenDependencyViolations,
  forbiddenFileViolations,
  forbiddenSpawnViolations,
  packageToolchainViolations,
  rootToolchainViolations,
  type ToolchainManifest,
  typecheckViolations,
} from './toolchain-policy';

const CANONICAL_TC =
  'tsc --noEmit --incremental --tsBuildInfoFile .cache/tc.tsbuildinfo -p ./tsconfig.tc.json';

const CATALOG = {
  '@biomejs/biome': '2.5.7',
  '@types/bun': '^1.4.3',
  '@typescript/native': 'npm:typescript@~7.0.2',
  turbo: '^2.11.10',
};

const ROOT_MANIFEST: ToolchainManifest = {
  packageManager: 'bun@1.4.3',
  engines: { node: '>=22.18.0' },
  catalog: CATALOG,
};

const ROOT_MISE_TOOLS: Record<string, unknown> = {
  bun: '1.4.3',
  node: '26.12.0',
};

const ROOT = {
  manifest: ROOT_MANIFEST,
  miseTools: ROOT_MISE_TOOLS,
  biomeSchema: 'https://biomejs.dev/schemas/2.5.7/schema.json',
  turboSchema: 'https://v2-11-3.turborepo.dev/schema.json',
  paths: ['bun.lock', 'package.json'],
  commandFiles: [],
};

test('competing tools are rejected by name and prefix, plugins an approved tool loads are not', () => {
  const violations = forbiddenDependencyViolations({
    devDependencies: {
      prettier: '^3',
      '@typescript-eslint/parser': '^8',
      vitest: '^5',
      esbuild: '^0.28',
      'eslint-plugin-solid': '^0.20',
      '@types/bun': '^1',
    },
  });
  expect(violations.map((line) => line.split(';')[0])).toEqual([
    'depends on prettier',
    'depends on @typescript-eslint/parser',
    'depends on vitest',
    'depends on esbuild',
  ]);
});

test('a catalogued dependency must come from the catalog', () => {
  expect(
    catalogBypassViolations(
      {
        devDependencies: {
          turbo: '^2.11.10',
          zod: '^4',
          typescript: 'catalog:',
        },
      },
      { turbo: '^2.11.10', typescript: '~6.0.3' }
    )
  ).toHaveLength(1);
});

test('type checking runs the native compiler through the canonical script', () => {
  const native = { devDependencies: { '@typescript/native': 'catalog:' } };
  expect(
    typecheckViolations({ ...native, scripts: { tc: CANONICAL_TC } })
  ).toEqual([]);
  expect(typecheckViolations({ scripts: { tc: CANONICAL_TC } })).toHaveLength(
    1
  );
  expect(
    typecheckViolations({ ...native, scripts: { tc: 'tsc --noEmit -p .' } })
  ).toHaveLength(1);
  expect(
    typecheckViolations({ scripts: { tc: 'bun run ../../swift-task.ts tc' } })
  ).toEqual([]);
});

test('package-manager and interpreter commands are rejected where a command can appear', () => {
  const text = [
    'run: bunx turbo run lint',
    'run: npx --yes lighthouse',
    'name: the npm registry is public',
    'run: python3 script.py',
  ].join('\n');
  expect(forbiddenCommandViolations('ci.yml', text)).toEqual([
    'ci.yml:2 runs `npx`; use `bunx`',
    'ci.yml:4 runs `python3`; use a Bun TypeScript script',
  ]);
  expect(forbiddenCommandViolations('mise-tasks/pr-load', text)).toHaveLength(
    1
  );
  expect(
    forbiddenCommandViolations('mise-tasks/pr-load', 'exec python3 x.py')
  ).toEqual([]);
  expect(
    forbiddenCommandViolations('health.yml', 'run: python3 x.py')
  ).toHaveLength(1);
});

test('spawning a package manager from source is rejected outside tests', () => {
  const spawned = `spawn('${'npx'}', ['x'])`;
  expect(
    forbiddenSpawnViolations([
      { path: 'scripts/a.ts', text: spawned },
      { path: 'scripts/a.test.ts', text: spawned },
      { path: 'scripts/b.ts', text: "spawn('bunx', ['x'])" },
    ])
  ).toHaveLength(1);
});

test('lockfiles and competing configuration are rejected, vendored skills and the Solid test transform are not', () => {
  expect(
    forbiddenFileViolations([
      'package-lock.json',
      '.nvmrc',
      'pkgs/x/.prettierrc.json',
      'libs/y/vitest.config.ts',
      '.husky/pre-commit',
      'pkgs/bun-test-solid-client-ts/src/babel.config.cjs',
      '.agents/skills/z/.eslintrc.json',
      'bun.lock',
    ])
  ).toHaveLength(5);
});

test('a package is checked for every rule at once', () => {
  expect(
    packageToolchainViolations({
      manifest: {
        scripts: { tc: CANONICAL_TC, dev: 'npm run x' },
        devDependencies: { jest: '^30' },
      },
      paths: ['yarn.lock'],
      sources: [],
    })
  ).toHaveLength(4);
});

test('the root pins one toolchain', () => {
  expect(rootToolchainViolations(ROOT)).toEqual([]);
  const drift = (override: Partial<typeof ROOT>) =>
    rootToolchainViolations({ ...ROOT, ...override });
  expect(
    drift({ manifest: { ...ROOT.manifest, packageManager: 'bun@1.4.2' } })
  ).toHaveLength(1);
  expect(drift({ miseTools: { bun: '1.5.0', node: '26.12.0' } })).toHaveLength(
    2
  );
  expect(drift({ miseTools: { bun: '1.4.3', node: '20.1.0' } })).toHaveLength(
    1
  );
  expect(
    drift({ biomeSchema: 'https://biomejs.dev/schemas/2.5.6/schema.json' })
  ).toHaveLength(1);
  expect(
    drift({ turboSchema: 'https://v2-12-0.turborepo.dev/schema.json' })
  ).toHaveLength(1);
  expect(
    drift({
      manifest: {
        ...ROOT.manifest,
        catalog: { ...CATALOG, '@typescript/native': '^6.0.3' },
      },
    })
  ).toHaveLength(1);
  expect(drift({ miseTools: { ...ROOT.miseTools, nvm: '1' } })).toHaveLength(1);
  expect(drift({ paths: ['package.json'] })).toHaveLength(1);
  expect(
    drift({
      manifest: {
        ...ROOT.manifest,
        devDependencies: { turbo: '^2.11.10' },
      },
    })
  ).toHaveLength(1);
});
