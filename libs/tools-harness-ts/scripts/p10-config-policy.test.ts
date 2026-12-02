import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  biomeViolations,
  codeownersViolations,
  oxlintViolations,
  P10_ENFORCEMENT_FILES,
  REQUIRED_COMPILER_OPTIONS,
  tsconfigViolations,
  wiringViolations,
  workflowViolations,
} from './p10-config-policy';

const ROOT = join(import.meta.dir, '../../..');

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function tracked(pattern: string): readonly string[] {
  return execFileSync('git', ['ls-files', pattern], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((path) => path.length > 0);
}

type Rules = Record<string, Record<string, unknown>>;

type BiomeConfig = {
  linter: { rules: Rules };
  overrides: unknown[];
};

function isBiomeConfig(value: unknown): value is BiomeConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    'linter' in value &&
    'overrides' in value &&
    Array.isArray(value.overrides)
  );
}

function biomeConfig(): BiomeConfig {
  const parsed: unknown = JSON.parse(read('biome.json'));
  if (!isBiomeConfig(parsed))
    throw new Error('biome.json has an unexpected shape');
  return parsed;
}

function group(rules: Rules, name: string): Record<string, unknown> {
  const found = rules[name];
  if (found === undefined) throw new Error(`biome.json has no ${name} rules`);
  return found;
}

const COMPLIANT_BASE = JSON.stringify({
  compilerOptions: REQUIRED_COMPILER_OPTIONS,
});

test('the repository base configuration states every required compiler option', () => {
  expect(
    tsconfigViolations('tsconfig.base.json', read('tsconfig.base.json'))
  ).toEqual([]);
});

test('no tsconfig in the repository weakens the base', () => {
  const paths = [...tracked('tsconfig*.json'), ...tracked('**/tsconfig*.json')];
  expect(paths.length).toBeGreaterThan(100);
  const issues = [...new Set(paths)].flatMap((path) =>
    tsconfigViolations(path, read(path))
  );
  expect(issues).toEqual([]);
});

test('the base is rejected when it drops or flips a required option', () => {
  expect(tsconfigViolations('tsconfig.base.json', COMPLIANT_BASE)).toEqual([]);
  const dropped = JSON.stringify({ compilerOptions: { strict: true } });
  expect(
    tsconfigViolations('tsconfig.base.json', dropped).length
  ).toBeGreaterThan(5);
  const flipped = JSON.stringify({
    compilerOptions: { ...REQUIRED_COMPILER_OPTIONS, noUnusedLocals: false },
  });
  expect(tsconfigViolations('tsconfig.base.json', flipped)).toEqual([
    'tsconfig.base.json: compilerOptions.noUnusedLocals must be true',
  ]);
});

test('a package configuration may not weaken the base in any known way', () => {
  for (const weaker of [
    { strict: false },
    { noImplicitAny: false },
    { strictNullChecks: false },
    { noCheck: true },
    { allowUnreachableCode: true },
    { noUncheckedIndexedAccess: false },
    { suppressImplicitAnyIndexErrors: true },
  ]) {
    const text = JSON.stringify({ compilerOptions: weaker });
    expect(tsconfigViolations('pkgs/a/tsconfig.tc.json', text).length).toBe(1);
  }
  const harmless = JSON.stringify({
    compilerOptions: { strict: true, types: [] },
  });
  expect(tsconfigViolations('pkgs/a/tsconfig.tc.json', harmless)).toEqual([]);
});

test('biome.json keeps its guards at error and its caps at or below the standard', () => {
  expect(biomeViolations(biomeConfig())).toEqual([]);
});

function loosened(change: (rules: Rules) => void) {
  const config = biomeConfig();
  change(config.linter.rules);
  return biomeViolations(config);
}

test('biome is rejected when a guard is downgraded or a cap is raised', () => {
  expect(
    loosened((rules) => {
      group(rules, 'suspicious')['noExplicitAny'] = 'warn';
    })
  ).toEqual([
    'biome.json: linter rule suspicious/noExplicitAny must be "error"',
  ]);
  expect(
    loosened((rules) => {
      delete group(rules, 'nursery')['noFloatingPromises'];
    }).length
  ).toBe(1);
  expect(
    loosened((rules) => {
      group(rules, 'complexity')['noExcessiveLinesPerFunction'] = {
        level: 'error',
        options: { maxLines: 200 },
      };
    })
  ).toEqual(['biome.json: noExcessiveLinesPerFunction may not exceed 70']);
});

test('a biome override cannot turn a guarded rule off for some files', () => {
  const config = biomeConfig();
  config.overrides.push({
    includes: ['**/tests/**'],
    linter: { rules: { suspicious: { noExplicitAny: 'off' } } },
  });
  expect(biomeViolations(config)).toEqual([
    'biome.json: an override sets suspicious/noExplicitAny to "off"',
  ]);
});

test('oxlint denies warnings, reports unused suppressions and has no warning rules', () => {
  expect(oxlintViolations(read('oxlint.config.mts'))).toEqual([]);
  expect(
    oxlintViolations("export default { rules: { 'a/b': 'warn' } };").length
  ).toBe(4);
});

test('the blocking workflows contain no way for a failing step to pass', () => {
  const workflows = new Map(
    ['verify-pr.yml', 'deploy.yml'].map((name) => [
      name,
      read(`.github/workflows/${name}`),
    ])
  );
  expect(workflowViolations(workflows)).toEqual([]);
  const evasive = new Map([
    ['verify-pr.yml', '      - run: bun lint || true\n'],
    ['deploy.yml', '        continue-on-error: true\n'],
  ]);
  expect(workflowViolations(evasive).length).toBe(2);
  expect(workflowViolations(new Map()).length).toBe(2);
});

test('every package lint and the root lint run the Power of 10 check', () => {
  expect(
    wiringViolations(read('libs/tools-harness-ts/scripts/lint-package.ts'))
  ).toEqual([]);
  expect(wiringViolations('export {};').length).toBe(1);
});

test('enforcement files exist and have a code owner', () => {
  for (const file of P10_ENFORCEMENT_FILES)
    expect(read(file).length).toBeGreaterThan(0);
  expect(codeownersViolations(read('.github/CODEOWNERS'))).toEqual([]);
  expect(codeownersViolations('* @someone\n').length).toBe(
    P10_ENFORCEMENT_FILES.length
  );
});

test('every Power of 10 implementation file is listed as enforcement', () => {
  const implementation = tracked('libs/tools-harness-ts/scripts/p10-*.ts')
    .filter((path) => !path.endsWith('.test.ts'))
    .sort();
  expect(
    [...P10_ENFORCEMENT_FILES]
      .filter((path) => path.includes('/scripts/p10-'))
      .sort()
  ).toEqual(implementation);
});
