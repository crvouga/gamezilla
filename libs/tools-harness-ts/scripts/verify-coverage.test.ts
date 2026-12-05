import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { coverageFailures } from './coverage-thresholds';
import type { FileCoverage, LcovRecord } from './lcov';
import {
  countBranches,
  countLines,
  formatLcov,
  mergeInto,
  parseLcov,
} from './lcov';
import type { PackagePlan } from './packages';
import { listSourceFiles } from './packages';
import { formatPercent, summarize, summarizePackage } from './report';
import {
  coverageWorkerEnv,
  defaultCoverageJobs,
  parseOptions,
  scriptShellArgv,
} from './verify-coverage';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const EQUAL_DIR = join(REPO_ROOT, 'pkgs/equal-shared-ts');
const EQUAL_SOURCE = join(EQUAL_DIR, 'src/is-equal.ts');
const ASSERT_SOURCE = join(
  REPO_ROOT,
  'pkgs/assert-root-shared-ts/src/assert.ts'
);

// regression: coverage-nested-concurrency-oversubscribes-runner
test('coverage on two cores does not launch twenty concurrent tests per package', () => {
  expect(coverageWorkerEnv({}, 2, 4)['VERIFY_TEST_CONCURRENCY']).toBe('1');
});

// regression: coverage-runner-requires-posix-shell
test('on Windows a test script segment runs under Bun shell, not sh', () => {
  const segment =
    "echo --max-concurrency=$(echo 3) --path-ignore-patterns='**/*.contract.test.ts'";
  const argv = scriptShellArgv(segment, 'win32');
  expect(argv).toEqual([process.execPath, 'exec', segment]);
  expect(scriptShellArgv(segment, 'linux')).toEqual(['sh', '-c', segment]);
  const run = Bun.spawnSync([...argv]);
  expect(run.stdout.toString().trim()).toBe(
    '--max-concurrency=3 --path-ignore-patterns=**/*.contract.test.ts'
  );
});

test('coverage shares its CPU ceiling and keeps a lower explicit test limit', () => {
  assertProperty(
    'coverage CPU ceiling',
    fc.property(
      fc.integer({ min: 1, max: 128 }),
      fc.integer({ min: 1, max: 16 }),
      fc.integer({ min: 1, max: 32 }),
      (cpus, jobs, limit) => {
        const env = {
          VERIFY_TEST_CONCURRENCY: String(limit),
          VERIFY_PROFILE: 'nightly',
        };
        const worker = coverageWorkerEnv(env, cpus, jobs);
        const count = Number(worker['VERIFY_TEST_CONCURRENCY']);
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(limit);
        expect(count).toBeLessThanOrEqual(Math.max(1, Math.floor(cpus / jobs)));
        expect(worker['VERIFY_PROFILE']).toBe('nightly');
        expect(env['VERIFY_TEST_CONCURRENCY']).toBe(String(limit));
      }
    )
  );
});

function firstRecord(text: string, baseDir: string): LcovRecord {
  const [record] = parseLcov(text, baseDir);
  if (record === undefined) throw new Error('expected one lcov record');
  return record;
}

function planFor(dir: string, name: string): PackagePlan {
  return {
    name,
    tier: 'pkgs',
    dir,
    coverageRoot: join(dir, '.cache/coverage'),
    commands: ['bun test'],
  };
}

function recordFor(lines: readonly (readonly [number, number])[]): string {
  const body = lines.map(([line, hits]) => `DA:${line},${hits}`).join('\n');
  return `TN:\nSF:src/is-equal.ts\nFNF:2\nFNH:1\n${body}\nend_of_record\n`;
}

function indexOf(record: LcovRecord): Map<string, FileCoverage> {
  const index = new Map<string, FileCoverage>();
  mergeInto(index, record);
  return index;
}

describe('parseLcov', () => {
  test('resolves workspace-relative SF paths against the run cwd', () => {
    const text = [
      'TN:',
      'SF:src/is-equal.ts',
      'FNF:2',
      'FNH:1',
      'DA:1,3',
      'DA:2,0',
      'LF:2',
      'LH:1',
      'end_of_record',
      'TN:',
      'SF:../assert-root-shared-ts/src/assert.ts',
      'DA:5,1',
      'LF:1',
      'LH:1',
      'end_of_record',
      '',
    ].join('\n');
    const records = parseLcov(text, EQUAL_DIR);
    expect(records.map((record) => record.path)).toEqual([
      EQUAL_SOURCE,
      ASSERT_SOURCE,
    ]);
    expect(countLines(records[0]?.coverage)).toEqual({ found: 2, hit: 1 });
    expect(records[0]?.coverage.functionsFound).toBe(2);
    expect(records[0]?.coverage.functionsHit).toBe(1);
  });
});

describe('mergeInto', () => {
  test('unions lines across runs so any covering run wins', () => {
    const index = indexOf(
      firstRecord(
        recordFor([
          [1, 0],
          [2, 4],
        ]),
        EQUAL_DIR
      )
    );
    mergeInto(
      index,
      firstRecord(
        'TN:\nSF:src/is-equal.ts\nFNF:2\nFNH:2\nDA:1,7\nDA:3,1\nend_of_record\n',
        EQUAL_DIR
      )
    );

    const merged = index.get(EQUAL_SOURCE);
    expect(countLines(merged)).toEqual({ found: 3, hit: 3 });
    expect([...(merged?.lines ?? [])]).toEqual([
      [1, 7],
      [2, 4],
      [3, 1],
    ]);
    expect(merged?.functionsHit).toBe(2);
  });
});

describe('listSourceFiles', () => {
  test('keeps sources and drops colocated test files', () => {
    expect(listSourceFiles(EQUAL_DIR)).toEqual([EQUAL_SOURCE]);
  });
});

describe('summarizePackage', () => {
  test('counts uncovered sources as unreached files with no lines', () => {
    expect(
      summarizePackage(planFor(EQUAL_DIR, '@pkgs/equal-shared-ts'), new Map())
    ).toMatchObject({
      filesTotal: 1,
      filesReached: 0,
      linesFound: 0,
      linesHit: 0,
    });
  });

  test('rolls instrumented lines and reached files up per package', () => {
    const index = indexOf(
      firstRecord(
        recordFor([
          [1, 3],
          [2, 0],
        ]),
        EQUAL_DIR
      )
    );
    expect(
      summarizePackage(planFor(EQUAL_DIR, '@pkgs/equal-shared-ts'), index)
    ).toMatchObject({
      filesTotal: 1,
      filesReached: 1,
      linesFound: 2,
      linesHit: 1,
      functionsFound: 2,
      functionsHit: 1,
    });
  });
});

describe('formatLcov', () => {
  test('writes repo-relative paths that reparse to the same files', () => {
    const index = indexOf(
      firstRecord(
        'TN:\nSF:../assert-root-shared-ts/src/assert.ts\nDA:5,1\nend_of_record\n',
        EQUAL_DIR
      )
    );
    const reparsed = parseLcov(formatLcov(index, REPO_ROOT), REPO_ROOT);
    expect(reparsed.map((record) => record.path)).toEqual([ASSERT_SOURCE]);
    expect(countLines(reparsed[0]?.coverage)).toEqual({ found: 1, hit: 1 });
  });
});

describe('formatPercent', () => {
  test('renders one decimal and a placeholder for an empty set', () => {
    expect(formatPercent(1, 3)).toBe('33.3%');
    expect(formatPercent(0, 0)).toBe('-');
  });
});

const THRESHOLD_PLAN = planFor(EQUAL_DIR, '@pkgs/equal-shared-ts');

test('CLI floors override the environment per metric', () => {
  const options = parseOptions(
    ['--min-lines=0', '--min-branches', '75.25', '-v', 'equal'],
    {
      VERIFY_MIN_LINE_COVERAGE: '80',
      VERIFY_MIN_FUNCTION_COVERAGE: '65',
      VERIFY_MIN_BRANCH_COVERAGE: '90',
    }
  );
  expect(options.thresholds).toEqual([
    { metric: 'lines', minimum: 0 },
    { metric: 'functions', minimum: 65 },
    { metric: 'branches', minimum: 75.25 },
  ]);
  expect(options.filters).toEqual(['equal']);
  expect(options.verbose).toBe(true);
  expect(parseOptions([]).thresholds).toEqual([]);
});

test.each(['', 'NaN', '-1', '101'])('rejects an invalid floor %j', (value) => {
  expect(() => parseOptions([`--min-lines=${value}`])).toThrow('--min-lines');
  expect(() => parseOptions([], { VERIFY_MIN_LINE_COVERAGE: value })).toThrow(
    'VERIFY_MIN_LINE_COVERAGE'
  );
});

test('checks all three metrics against the merged totals including exact equality', () => {
  const index = indexOf(
    firstRecord(
      'SF:src/is-equal.ts\nDA:1,1\nDA:2,0\nFNF:4\nFNH:3\nBRF:4\nBRH:1\nend_of_record\n',
      EQUAL_DIR
    )
  );
  const { totals } = summarize([THRESHOLD_PLAN], index);
  const exact = parseOptions([
    '--min-lines=50',
    '--min-functions=75',
    '--min-branches=25',
  ]);
  expect(coverageFailures(totals, exact.thresholds)).toEqual([]);
  const above = parseOptions([
    '--min-lines=50.01',
    '--min-functions=80',
    '--min-branches=26',
  ]);
  expect(coverageFailures(totals, above.thresholds)).toEqual([
    '[coverage] line coverage is 50%, below required 50.01%',
    '[coverage] function coverage is 75%, below required 80%',
    '[coverage] branch coverage is 25%, below required 26%',
  ]);
});

test('an exact threshold still passes when the ratio is inexact in binary', () => {
  const { totals } = summarize([THRESHOLD_PLAN], new Map());
  expect(
    coverageFailures({ ...totals, linesHit: 29, linesFound: 100 }, [
      { metric: 'lines', minimum: 29 },
    ])
  ).toEqual([]);
});

test('a positive floor fails when the runner provides no branch data', () => {
  const options = parseOptions(['--min-branches=1']);
  const { totals } = summarize([THRESHOLD_PLAN], new Map());
  expect(coverageFailures(totals, options.thresholds)).toEqual([
    '[coverage] branch coverage is 0% (no coverage data), below required 1%',
  ]);
});

test('merges and round-trips branch identities across LCOV runs', () => {
  const index = indexOf(
    firstRecord(
      'SF:src/is-equal.ts\nBRDA:1,0,0,2\nBRDA:1,0,1,-\nBRF:2\nBRH:1\nend_of_record\n',
      EQUAL_DIR
    )
  );
  mergeInto(
    index,
    firstRecord(
      'SF:src/is-equal.ts\nBRDA:1,0,0,0\nBRDA:1,0,1,1\nBRF:2\nBRH:1\nend_of_record\n',
      EQUAL_DIR
    )
  );
  expect(countBranches(index.get(EQUAL_SOURCE))).toEqual({ found: 2, hit: 2 });
  const reparsed = firstRecord(formatLcov(index, REPO_ROOT), REPO_ROOT);
  expect(countBranches(reparsed.coverage)).toEqual({ found: 2, hit: 2 });
});

test('defaultCoverageJobs scales with available CPUs cleanly', () => {
  expect(defaultCoverageJobs(4)).toBe(4);
  expect(defaultCoverageJobs(1)).toBe(1);
  expect(defaultCoverageJobs(0)).toBe(1);
  expect(parseOptions([]).jobs).toBeGreaterThanOrEqual(1);
});
