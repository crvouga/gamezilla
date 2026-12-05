import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Result } from './verify-shard-results';
import {
  formatJunit,
  formatMarkdown,
  formatTable,
  shardFailureLines,
  suiteOf,
  summarize,
} from './verify-verdict';

function result(taskId: string, passed: boolean): Result {
  return {
    taskId,
    hash: 'h',
    passed,
    cache: 'MISS',
    milliseconds: 1,
    exitCode: passed ? 0 : 1,
  };
}

const JOBS = [
  { name: 'verify:start', result: 'success' },
  { name: 'verify:shards', result: 'success' },
];

describe('verify verdict', () => {
  test('groups task identities into suites', () => {
    expect(suiteOf('@apps/product-ts#tc')).toBe('Typecheck');
    expect(suiteOf('@apps/product-ts#test:contract:render')).toBe(
      'Contract tests'
    );
    expect(suiteOf('@apps/product-ts#test:contract:3')).toBe('Contract tests');
    expect(suiteOf('@pkgs/matchmaking-root-harness-ts#verify:models:0')).toBe(
      'Quint models'
    );
    expect(suiteOf('@libs/chess-root-harness-ts#verify:models:7')).toBe(
      'Quint models'
    );
    expect(suiteOf('@libs/profile-harness-ts#verify:models:2:8')).toBe(
      'Quint models'
    );
    expect(suiteOf('@libs/tools-harness-ts#verify:root-lint')).toBe(
      'Lint and boundaries'
    );
    expect(suiteOf('@apps/product-ts#test:spec:12')).toBe('Gherkin specs');
    expect(suiteOf('@apps/product-ts#verify:models')).toBe('Quint models');
    expect(suiteOf('@libs/tools-harness-ts#verify:secrets')).toBe('Security');
    expect(suiteOf('@libs/tools-harness-ts#ci:audit')).toBe('Security');
    expect(suiteOf('@libs/runtime-server-ts#verify:schema-evolution')).toBe(
      'Database schema'
    );
    expect(suiteOf('@libs/tools-harness-ts#ci:syncpack')).toBe(
      'Repository gates'
    );
  });
});

describe('verify verdict: failures across shards', () => {
  test('reports every failure across shards, not only the first', () => {
    const verdict = summarize({
      planned: ['@a/x#tc', '@a/x#test', '@a/y#test:spec:0', '@a/y#test:spec:1'],
      shards: [
        { index: 1, verdict: 1, tasks: [result('@a/y#test:spec:0', false)] },
        {
          index: 0,
          verdict: 1,
          tasks: [result('@a/x#tc', true), result('@a/x#test', false)],
        },
      ],
      jobs: JOBS,
    });
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toBe(3);
    const gherkin = present(
      verdict.suites.find((s) => s.name === 'Gherkin specs'),
      "verdict.suites.find((s) => s.name === 'Gherkin specs')"
    );
    expect(gherkin.failed.map((task) => [task.taskId, task.reason])).toEqual([
      ['@a/y#test:spec:0', 'failed'],
      ['@a/y#test:spec:1', 'missing'],
    ]);
    const table = formatTable(verdict);
    expect(table).toContain('Typecheck');
    expect(table).toMatch(/Unit tests\s+FAIL {3}1/);
    expect(table).toContain('3 total failures across 2 suites');
  });

  test('a green run with a failed upstream job is still red', () => {
    const verdict = summarize({
      planned: ['@a/x#tc'],
      shards: [{ index: 0, verdict: 0, tasks: [result('@a/x#tc', true)] }],
      jobs: [...JOBS.slice(1), { name: 'verify:start', result: 'failure' }],
    });
    expect(verdict.passed).toBe(false);
    expect(formatTable(verdict)).toContain('job verify:start');
  });
});

describe('verify verdict: evidence and reports', () => {
  test('a run with no evidence never passes', () => {
    const verdict = summarize({
      planned: [],
      shards: [],
      jobs: [{ name: 'verify:start', result: 'failure' }],
    });
    expect(verdict.passed).toBe(false);
    expect(formatTable(verdict)).toMatch(/job verify:start\s+FAILURE/);
    expect(formatTable(verdict)).toContain(
      'No task verdicts: 1 jobs did not succeed'
    );
  });

  test('markdown and JUnit name the failing task and its evidence', () => {
    const verdict = summarize({
      planned: ['@a/x#test'],
      shards: [{ index: 4, verdict: 1, tasks: [result('@a/x#test', false)] }],
      jobs: JOBS,
    });
    const markdown = formatMarkdown(verdict, 'https://example.test/run');
    expect(markdown).toContain('| Unit tests | FAIL | 1 | 1 |');
    expect(markdown).toContain('`verify-evidence-4`');
    const junit = formatJunit(verdict);
    expect(junit).toContain(
      '<testsuite name="Unit tests" tests="1" failures="1">'
    );
    expect(junit).toContain('name="@a/x#test"');
  });
});

test('verify:end says why each red shard is red, in shard order, and skips green ones', () => {
  const shard = (index: number, headline?: string) => ({
    index,
    verdict: headline ? 124 : 0,
    tasks: [],
    ...(headline ? { failure: { kind: 'shard-deadline', headline } } : {}),
  });
  expect(
    shardFailureLines([shard(63, 'late'), shard(1), shard(7, 'early')])
  ).toEqual(['early', 'late']);
});
