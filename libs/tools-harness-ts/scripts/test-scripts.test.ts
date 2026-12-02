import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { testScriptViolations } from './test-scripts';

const spec = 'bun run ../../libs/harness-ts/scripts/test-spec.ts';

function gateScriptsFor(
  dirs: readonly string[],
  withTest: boolean
): Record<string, string> {
  const scripts: Record<string, string> = {};
  if (dirs.length > 0) {
    scripts['test'] =
      `bun test --path-ignore-patterns='tests/harness/**' ${dirs.join(' ')}`;
  }
  if (withTest) scripts['test:spec'] = spec;
  return scripts;
}

function listedViolationLines(
  scripts: Record<string, string>,
  files: string[]
): Set<string> {
  return new Set(
    testScriptViolations({ scripts, files })
      .join('\n')
      .split('\n')
      .map((line) => line.trim())
  );
}

function isReached(
  file: string,
  dirs: readonly string[],
  withTest: boolean
): boolean {
  return file.startsWith('tests/harness/')
    ? withTest
    : dirs.some((dir) => file.startsWith(`${dir}/`));
}

describe('testScriptViolations', () => {
  test('a plain `bun test` over tests/ is clean', () => {
    expect(
      testScriptViolations({
        scripts: { test: 'bun test' },
        files: ['src/a.ts', 'tests/a.test.ts'],
      })
    ).toEqual([]);
  });

  test('bans --pass-with-no-tests, --rerun-each and --retry', () => {
    const errors = testScriptViolations({
      scripts: {
        test: 'bun test --pass-with-no-tests',
        'test:contract': 'bun test --rerun-each 3 tests/a.contract.test.ts',
        'test:spec': `${spec} --retry 2`,
      },
      files: [
        'tests/a.test.ts',
        'tests/a.contract.test.ts',
        'tests/harness/x.test.ts',
      ],
    }).join('\n');
    expect(errors).toContain('"test" uses --pass-with-no-tests');
    expect(errors).toContain('"test:contract" uses --rerun-each');
    expect(errors).toContain('"test:spec" uses --retry');
  });

  // regression: harness-preload-timeout-first-file-only
});

describe('testScriptViolations: bans and gate scripts', () => {
  test('a product-harness test script passes its timeout on the command line', () => {
    const harness = 'bun test --preload @libs/harness-ts/preload tests';
    expect(
      testScriptViolations({
        scripts: { test: harness },
        files: ['tests/a.test.ts'],
      }).join('\n')
    ).toContain('"test" preloads @libs/harness-ts/preload without --timeout');
    expect(
      testScriptViolations({
        scripts: { test: `${harness} --timeout 240000` },
        files: ['tests/a.test.ts'],
      })
    ).toEqual([]);
  });

  test('a gate script that matches no file is reported', () => {
    expect(
      testScriptViolations({
        scripts: { test: 'bun test tests' },
        files: ['src/a.ts'],
      }).join('\n')
    ).toContain('"test" runs no test files');
  });
});

describe('testScriptViolations: native runners and custom runners', () => {
  test('a native test runner owns every Swift file in tests/', () => {
    const swift =
      'bun run ../../libs/tools-harness-ts/scripts/swift-task.ts test';
    expect(
      testScriptViolations({
        scripts: { test: swift },
        files: ['Package.swift', 'src/a.swift', 'tests/a-tests.swift'],
      })
    ).toEqual([]);
    expect(
      testScriptViolations({
        scripts: { test: swift },
        files: ['Package.swift', 'src/a.swift'],
      })
    ).toEqual([
      '"test" runs no test files — delete the script, or fix its path filter',
    ]);
    expect(
      testScriptViolations({
        scripts: {},
        files: ['src/a.swift', 'tests/a-tests.swift'],
      })
    ).toEqual([expect.stringContaining('test files no gate script runs')]);
  });

  test('a custom runner is reported, not trusted', () => {
    expect(
      testScriptViolations({
        scripts: { test: 'bun run scripts/my-runner.ts' },
        files: ['tests/a.test.ts'],
      }).join('\n')
    ).toContain('cannot be verified');
  });
});

describe('testScriptViolations: spec split and harness runners', () => {
  test('spec split: test ignores tests/harness, the harness runner picks it up', () => {
    expect(
      testScriptViolations({
        scripts: {
          test: "bun test --path-ignore-patterns='tests/harness/**'",
          'test:spec': spec,
        },
        files: ['tests/a.test.ts', 'tests/harness/b.test.tsx'],
      })
    ).toEqual([]);
  });

  test('the harness runner with no spec file still runs the package specs', () => {
    const scripts = { 'test:spec': spec };
    expect(
      testScriptViolations({ scripts, files: [], specDomains: ['friends'] })
    ).toEqual([]);
    expect(testScriptViolations({ scripts, files: [] }).join('\n')).toContain(
      '"test:spec" runs no test files'
    );
  });

  test('a file every gate script ignores is an orphan', () => {
    expect(
      testScriptViolations({
        scripts: { test: "bun test --path-ignore-patterns='**/*.test.tsx'" },
        files: ['tests/a.test.ts', 'tests/b.test.tsx'],
      }).join('\n')
    ).toContain('tests/b.test.tsx');
  });
});

describe('testScriptViolations: env prefixes and render contracts', () => {
  test('an env prefix still reaches the contract part file', () => {
    expect(
      testScriptViolations({
        scripts: {
          'test:contract:0':
            'CONTRACT_PART=0/2 bun test tests/quint/model-checks.test.ts',
        },
        files: ['tests/quint/model-checks.test.ts'],
      })
    ).toEqual([]);
  });

  test('the render contract script reaches its own test file', () => {
    expect(
      testScriptViolations({
        scripts: {
          test: "bun test --path-ignore-patterns='**/*.contract.test.ts' tests",
          'test:contract': 'bun test tests/model.contract.test.ts',
          'test:contract:render': 'bun test tests/render.contract.test.ts',
        },
        files: [
          'tests/a.test.ts',
          'tests/model.contract.test.ts',
          'tests/render.contract.test.ts',
        ],
      })
    ).toEqual([]);
  });
});

describe('testScriptViolations: disabled files and orphans', () => {
  test('a POSIX-only file is disabled, not orphaned', () => {
    expect(
      testScriptViolations({
        scripts: {
          test: "bun test --path-ignore-patterns='**/*.posix.test.ts' tests",
          'test:posix': 'bun test tests/groups.posix.test.ts',
        },
        files: ['tests/a.test.ts', 'tests/groups.posix.test.ts'],
      })
    ).toEqual([]);
  });

  const segment = fc.stringMatching(/^f[a-z0-9-]{0,6}$/);
  const testFile = fc
    .tuple(
      fc.constantFrom('tests', 'src', 'tests/harness', 'scripts'),
      segment,
      fc.constantFrom('.test.ts', '.test.tsx', '.contract.test.ts')
    )
    .map(([dir, name, ext]) => `${dir}/${name}${ext}`);

  test('property: a file is an orphan iff no gate script reaches it', () => {
    assertProperty(
      'orphan iff unreached',
      fc.property(
        fc.uniqueArray(testFile, { minLength: 1, maxLength: 12 }),
        fc.subarray(['tests', 'src', 'scripts']),
        fc.boolean(),
        (files, dirs, withTest) => {
          const listed = listedViolationLines(
            gateScriptsFor(dirs, withTest),
            files
          );
          for (const file of files) {
            expect(listed.has(file)).toBe(!isReached(file, dirs, withTest));
          }
        }
      )
    );
  });
});
