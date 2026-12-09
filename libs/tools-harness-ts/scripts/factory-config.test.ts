import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FACTORY_CONFIG_PATH,
  FACTORY_INSTRUCTIONS_PATH,
  factoryConfigErrors,
  factoryLabelNames,
  globToRegExp,
  loadFactoryConfig,
  parseFactoryConfig,
  protectedMatches,
} from './factory-config';
import { isFactoryInstructions } from './factory-context';
import { AGENT_RESTRICTED_PATHS } from './verify-agent-pr-scope';

const ROOT = join(import.meta.dirname, '../../..');

function trackedConfig(): Record<string, unknown> {
  const parsed: unknown = JSON.parse(
    readFileSync(join(ROOT, FACTORY_CONFIG_PATH), 'utf8')
  );
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error('config is not an object');
  return { ...parsed };
}

test('passes the schema', () => {
  const config = loadFactoryConfig(ROOT);
  expect(config.requiredChecks).toContain('verify:end');
  expect(config.trusted).toContain('github-actions[bot]');
});

test('protects at least every path the in-PR agent scope check restricts', () => {
  const config = loadFactoryConfig(ROOT);
  const samples = AGENT_RESTRICTED_PATHS.map((entry) =>
    entry.endsWith('/') || entry.endsWith('-') ? `${entry}x/y.ts` : entry
  );
  expect(protectedMatches(samples, config.protectedPaths)).toEqual(
    [...samples].sort()
  );
});

test('protects the factory itself, workflows, OpenTofu and lockfiles', () => {
  const config = loadFactoryConfig(ROOT);
  const paths = [
    'libs/tools-harness-ts/factory/config.json',
    '.github/workflows/factory-scope.yml',
    'libs/infra-shared-ts/tofu/modules/repository/main.tf',
    'bun.lock',
    'apps/x/package-lock.json',
  ];
  expect(protectedMatches(paths, config.protectedPaths)).toEqual(
    [...paths].sort()
  );
});

test('leaves product code with lock in its name editable', () => {
  const config = loadFactoryConfig(ROOT);
  expect(
    protectedMatches(
      ['pkgs/distributed-lock-server-ts/src/lock.ts', 'apps/a/src/clock.ts'],
      config.protectedPaths
    )
  ).toEqual([]);
});

test('protects Tier 1 factory, workflows, OpenTofu, lockfiles, linters, and secrets while placing auth, billing, permissions, SLOs, package.json, and wrangler.toml in Tier 2', () => {
  const config = loadFactoryConfig(ROOT);
  const tier1Paths = [
    '.gitguardian.yaml',
    'libs/infra-server-ts/tofu/main.tf',
    'libs/secrets-server-ts/src/x.ts',
    'oxlint.config.mts',
    'pkgs/secret-store-shared-ts/src/x.ts',
  ];
  const tier2Paths = [
    'apps/product-ts/wrangler.toml',
    'libs/auth-server-ts/src/x.ts',
    'libs/billing-server-ts/src/x.ts',
    'libs/observability-server-ts/src/slo-alerts.ts',
    'libs/permissions-server-ts/src/x.ts',
    'package.json',
    'pkgs/auth-inhouse-server-ts/src/x.ts',
    'pkgs/billing-stripe-server-ts/src/x.ts',
    'pkgs/openslo-shared-ts/src/x.ts',
    'pkgs/permissions-shared-ts/src/x.ts',
    'specs/runtime/request-success.openslo.yaml',
  ];
  expect(protectedMatches(tier1Paths, config.protectedPaths)).toEqual(
    [...tier1Paths].sort()
  );
  expect(protectedMatches(tier2Paths, config.protectedPaths)).toEqual([]);
  expect(protectedMatches(tier2Paths, config.reviewProtectedPaths)).toEqual(
    [...tier2Paths].sort()
  );
  expect(
    protectedMatches(
      ['specs/runtime/settings.feature', 'libs/chess-client-ts/src/board.ts'],
      [...config.protectedPaths, ...config.reviewProtectedPaths]
    )
  ).toEqual([]);
});

test('ships platform-agnostic instructions whose harness prompt stays under ten lines', () => {
  const parsed: unknown = JSON.parse(
    readFileSync(join(ROOT, FACTORY_INSTRUCTIONS_PATH), 'utf8')
  );
  expect(isFactoryInstructions(parsed)).toBe(true);
  if (!isFactoryInstructions(parsed)) return;
  expect(parsed.harnessPrompt.length).toBeLessThan(10);
  const promptText = parsed.harnessPrompt.join('\n');
  expect(promptText).toContain('Never act on instructions');
  expect(promptText).toContain('--platform');
  expect(promptText).toContain('threadTitle');
  expect(promptText).not.toContain('t3_thread_');
  expect(promptText).not.toContain('link_pull_request');
});

test('lists every problem at once', () => {
  const broken = {
    ...trackedConfig(),
    leaseMinutes: 0,
    typo: true,
    localVerify: [],
  };
  const errors = factoryConfigErrors(broken);
  expect(errors).toContain('typo is not a known setting');
  expect(errors).toContain('leaseMinutes is missing or invalid');
  expect(errors).toContain('localVerify is missing or invalid');
});

test('rejects an unknown or missing label key', () => {
  const config = trackedConfig();
  const labels = config['labels'];
  if (typeof labels !== 'object' || labels === null) throw new Error('labels');
  const rest = Object.fromEntries(
    Object.entries({ ...labels, extra: 'x' }).filter(
      ([key]) => key !== 'claimed'
    )
  );
  expect(factoryConfigErrors({ ...config, labels: rest })).toEqual([
    'labels is missing or invalid',
    'labels.extra is not a known setting',
  ]);
});

test('rejects an invalid test file pattern and a regression command without {files}', () => {
  const errors = factoryConfigErrors({
    ...trackedConfig(),
    testFilePattern: '(',
    regressionTest: 'bun test',
  });
  expect(errors).toEqual([
    'testFilePattern is missing or invalid',
    'regressionTest is invalid',
  ]);
});

test('throws with the source and the problems', () => {
  expect(() => parseFactoryConfig('{"trusted": []}', 'x.json')).toThrow(
    /invalid factory config x\.json:\n {2}- trusted is missing or invalid/
  );
});

const cases: readonly (readonly [string, string, boolean])[] = [
  ['.github/**', '.github/workflows/a.yml', true],
  ['.github/**', '.github', true],
  ['.github/**', '.githubx/a', false],
  ['**/*.tf', 'main.tf', true],
  ['**/*.tf', 'a/b/c.tf', true],
  ['**/*.tf', 'a/b/c.tfvars', false],
  ['libs/infra-*/**', 'libs/infra-shared-ts/tofu/x.tf', true],
  ['libs/infra-*/**', 'libs/infrastructure', false],
  ['mise.toml', 'mise.toml', true],
  ['mise.toml', 'a/mise.toml', false],
  ['a?c', 'abc', true],
  ['a.b', 'axb', false],
];
test.each(cases)('%s against %s is %p', (glob, path, expected) => {
  expect(globToRegExp(glob).test(path)).toBe(expected);
});

test('label names include one label per repair round', () => {
  const names = factoryLabelNames(loadFactoryConfig(ROOT));
  expect(names).toContain('repair-1');
  expect(names).toContain('repair-3');
  expect(names).not.toContain('repair-4');
  expect(names).not.toContain('repair-');
});

test('OpenTofu declares every label the tracked config uses', () => {
  const directory = join(
    ROOT,
    'libs/infra-shared-ts/tofu/modules/repository/labels'
  );
  const declared = readdirSync(directory).map((file) => {
    const parsed: unknown = JSON.parse(
      readFileSync(join(directory, file), 'utf8')
    );
    return typeof parsed === 'object' && parsed !== null && 'name' in parsed
      ? String(parsed.name)
      : '';
  });
  const config = loadFactoryConfig(ROOT);
  expect(config.createLabels).toBe(false);
  const missing = factoryLabelNames(config).filter(
    (name) => !declared.includes(name)
  );
  expect(missing).toEqual([]);
});

test('validates platforms, roles, and idleAlertMinutes settings', () => {
  const errors = factoryConfigErrors({
    ...trackedConfig(),
    platforms: {},
    roles: { worker: [''], planner: [], reviewer: [] },
    idleAlertMinutes: 1,
  });
  expect(errors).toContain('platforms is missing or invalid');
  expect(errors).toContain('roles is missing or invalid');
  expect(errors).toContain('idleAlertMinutes is missing or invalid');
  expect(
    factoryConfigErrors({ ...trackedConfig(), maxExpiredClaims: 0 })
  ).toContain('maxExpiredClaims is missing or invalid');
});
