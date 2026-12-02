#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { isJsonRecord } from './json-fields';
import { parseJsonAs } from './parse-json-as';
import type { VerifySchedule } from './verify-plan-schedule';
import { verifySchedule } from './verify-plan-schedule';
import { restorePlan } from './verify-plan-transfer';
import { activeProfile } from './verify-profile';
import type { Result } from './verify-shard-results';
import type { VerifyPlan } from './verify-shards';
import { MEASURED_COSTS_PATH, measuredCosts } from './verify-task-costs';

export type ShardResult = {
  readonly index: number;
  readonly verdict: number;
  readonly tasks: readonly Result[];
  readonly failure?: { readonly kind: string; readonly headline: string };
};

export function shardFailureLines(
  shards: readonly ShardResult[]
): readonly string[] {
  return [...shards]
    .filter((shard) => shard.failure)
    .sort((a, b) => a.index - b.index)
    .map((shard) => present(shard.failure, 'shard.failure').headline);
}

export type FailedTask = {
  readonly taskId: string;
  readonly shard: number | null;
  readonly exitCode: number;
  readonly reason: 'failed' | 'interrupted' | 'missing';
};

export type Suite = {
  readonly name: string;
  readonly tasks: number;
  readonly failed: readonly FailedTask[];
};

export type Verdict = {
  readonly passed: boolean;
  readonly suites: readonly Suite[];
  readonly jobs: readonly { name: string; result: string }[];
  readonly failures: number;
};

const SUITES: readonly (readonly [string, RegExp])[] = [
  ['Typecheck', /^tc$/],
  ['Lint and boundaries', /^(lint|verify:root-lint)$/],
  ['Unit tests', /^test$/],
  ['Contract tests', /^test:contract(:render|:\d+)?$/],
  ['Gherkin specs', /^test:spec(:\d+)?$/],
  ['Quint models', /^verify:models(?::\d+){0,2}$/],
  ['Spec and conformance', /^ci:(specs|conformance|spec-ownership|goals)$/],
  ['Database schema', /^verify:schema-evolution$/],
  ['Security', /^(verify:secrets|ci:audit)$/],
  [
    'Build',
    /^(build|src|verify:worker-bundle|verify:rendered-worker|verify:worker-retirement)$/,
  ],
  ['Repository gates', /./],
];

export function suiteOf(taskId: string): string {
  const task = taskId.slice(taskId.indexOf('#') + 1);
  return present(
    SUITES.find(([, pattern]) => pattern.test(task)),
    'SUITES.find(([, pattern]) => pattern.test(task))'
  )[0];
}

const PASSING_JOB_RESULTS = new Set(['success', 'cached']);

function failedJobs(jobs: Verdict['jobs']): Verdict['jobs'] {
  return jobs.filter((job) => !PASSING_JOB_RESULTS.has(job.result));
}

export function jobResults(
  results: Readonly<Record<'start' | 'shards', string | undefined>>,
  schedule: Pick<VerifySchedule, 'shards'> | null
): Verdict['jobs'] {
  const scheduled = {
    start: true,
    shards: schedule === null || schedule.shards.length > 0,
  };
  return (['start', 'shards'] as const).map((job) => {
    const raw = results[job] ?? 'unknown';
    const result = raw === 'cached' ? 'unknown' : raw;
    return {
      name: `verify:${job}`,
      result: result === 'skipped' && !scheduled[job] ? 'cached' : result,
    };
  });
}

function failure(result: Result, shard: number): FailedTask {
  return {
    taskId: result.taskId,
    shard,
    exitCode: result.exitCode,
    reason: result.interrupted ? 'interrupted' : 'failed',
  };
}

export function summarize(args: {
  readonly planned: readonly string[];
  readonly shards: readonly ShardResult[];
  readonly jobs: readonly { name: string; result: string }[];
}): Verdict {
  const failed = new Map<string, FailedTask>();
  const seen = new Set<string>();
  for (const shard of [...args.shards].sort((a, b) => a.index - b.index))
    for (const result of shard.tasks) {
      seen.add(result.taskId);
      if (!result.passed && !failed.has(result.taskId))
        failed.set(result.taskId, failure(result, shard.index));
    }
  for (const taskId of args.planned)
    if (!seen.has(taskId))
      failed.set(taskId, {
        taskId,
        shard: null,
        exitCode: 1,
        reason: 'missing',
      });
  const ids = new Set([...args.planned, ...seen]);
  const suites = SUITES.map(([name]) => ({
    name,
    tasks: [...ids].filter((id) => suiteOf(id) === name).length,
    failed: [...failed.values()]
      .filter((task) => suiteOf(task.taskId) === name)
      .sort((a, b) => (a.taskId < b.taskId ? -1 : 1)),
  })).filter((suite) => suite.tasks > 0);
  return {
    passed:
      failed.size === 0 && failedJobs(args.jobs).length === 0 && ids.size > 0,
    suites,
    jobs: args.jobs,
    failures: failed.size,
  };
}

export function formatTable(verdict: Verdict): string {
  const badJobs = failedJobs(verdict.jobs);
  const width = Math.max(
    20,
    ...verdict.suites.map((suite) => suite.name.length),
    ...badJobs.map((job) => `job ${job.name}`.length)
  );
  const lines = ['Release verification', ''];
  for (const suite of verdict.suites)
    lines.push(
      `${suite.name.padEnd(width + 2)}${suite.failed.length ? 'FAIL' : 'PASS'}${suite.failed.length ? `   ${suite.failed.length}` : ''}`
    );
  for (const job of badJobs)
    lines.push(
      `${`job ${job.name}`.padEnd(width + 2)}${job.result.toUpperCase()}`
    );
  const red = verdict.suites.filter((suite) => suite.failed.length).length;
  lines.push('', verdictLine(verdict, red, badJobs.length));
  return lines.join('\n');
}

function verdictLine(verdict: Verdict, red: number, badJobs: number): string {
  if (verdict.passed) return 'Every required gate passed';
  if (verdict.suites.length === 0)
    return `No task verdicts: ${badJobs} jobs did not succeed`;
  return `${verdict.failures} total failures across ${red} suites`;
}

function evidenceOf(task: FailedTask, reports: boolean): string {
  if (task.shard === null) return 'no verdict (shard crashed or cancelled)';
  return reports
    ? `\`verify-evidence-${task.shard}\`, \`observability-traces-*-${task.shard}\``
    : `the log of \`verify:shards (${task.shard})\``;
}

export function formatMarkdown(
  verdict: Verdict,
  runUrl: string,
  reports = true
): string {
  const lines = [
    `## ${verdict.passed ? '✅' : '❌'} Release verification`,
    '',
    '| Suite | Result | Failures | Tasks |',
    '|---|---|---|---|',
    ...verdict.suites.map(
      (suite) =>
        `| ${suite.name} | ${suite.failed.length ? 'FAIL' : 'PASS'} | ${suite.failed.length} | ${suite.tasks} |`
    ),
    '',
  ];
  for (const job of failedJobs(verdict.jobs))
    lines.push(`- job \`${job.name}\`: **${job.result}**`);
  for (const suite of verdict.suites.filter((suite) => suite.failed.length)) {
    lines.push('', `### ${suite.name}`, '');
    for (const task of suite.failed)
      lines.push(
        `- \`${task.taskId}\` — ${task.reason} (exit ${task.exitCode}); evidence ${evidenceOf(task, reports)}`
      );
  }
  lines.push('', `${reports ? 'Logs and artifacts' : 'Logs'}: ${runUrl}`, '');
  return lines.join('\n');
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function formatJunit(verdict: Verdict): string {
  const suites = verdict.suites.map((suite) => {
    const cases = suite.failed.map(
      (task) =>
        `    <testcase classname="${escapeXml(suite.name)}" name="${escapeXml(task.taskId)}"><failure message="${task.reason} (exit ${task.exitCode})">${escapeXml(evidenceOf(task, true))}</failure></testcase>`
    );
    return [
      `  <testsuite name="${escapeXml(suite.name)}" tests="${suite.tasks}" failures="${suite.failed.length}">`,
      ...cases,
      '  </testsuite>',
    ].join('\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="verification" failures="${verdict.failures}">\n${suites.join('\n')}\n</testsuites>\n`;
}

const ROOT = join(import.meta.dirname, '../../..');
const DIRECTORY = join(ROOT, '.cache/verify-ci');

function isResultRecord(value: unknown): boolean {
  return (
    isJsonRecord(value) &&
    typeof value['taskId'] === 'string' &&
    typeof value['hash'] === 'string' &&
    typeof value['passed'] === 'boolean' &&
    typeof value['cache'] === 'string' &&
    typeof value['milliseconds'] === 'number' &&
    typeof value['exitCode'] === 'number'
  );
}

export function isShardResult(value: unknown): value is ShardResult {
  return (
    isJsonRecord(value) &&
    typeof value['index'] === 'number' &&
    typeof value['verdict'] === 'number' &&
    Array.isArray(value['tasks']) &&
    value['tasks'].every(isResultRecord)
  );
}

function isPlannedTaskRecord(value: unknown): boolean {
  return isJsonRecord(value) && typeof value['taskId'] === 'string';
}

function isVerifyPlan(value: unknown): value is VerifyPlan {
  return (
    isJsonRecord(value) &&
    Array.isArray(value['tasks']) &&
    value['tasks'].every(isPlannedTaskRecord) &&
    Array.isArray(value['shards'])
  );
}

function readEvidence(): {
  plan: VerifyPlan | null;
  shards: ShardResult[];
} {
  const payload = join(DIRECTORY, 'plan.payload');
  if (existsSync(payload)) restorePlan(readFileSync(payload, 'utf8'));
  const planPath = join(DIRECTORY, 'plan.json');
  const plan = existsSync(planPath)
    ? parseJsonAs(readFileSync(planPath, 'utf8'), isVerifyPlan)
    : null;
  const results = join(DIRECTORY, 'results');
  const shards = existsSync(results)
    ? readdirSync(results)
        .filter((file) => /^shard-\d+\.json$/.test(file))
        .map((file) =>
          parseJsonAs(readFileSync(join(results, file), 'utf8'), isShardResult)
        )
    : [];
  return { plan, shards };
}

function runUrlOf(env: NodeJS.ProcessEnv): string {
  return `${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${env['GITHUB_REPOSITORY'] ?? ''}/actions/runs/${env['GITHUB_RUN_ID'] ?? ''}`;
}

function writeReports(
  verdict: Verdict,
  markdown: string,
  reports: boolean
): void {
  writeFileSync(join(DIRECTORY, 'verdict.json'), JSON.stringify(verdict));
  if (!reports) return;
  writeFileSync(join(DIRECTORY, 'verdict.md'), markdown);
  writeFileSync(join(DIRECTORY, 'verdict.junit.xml'), formatJunit(verdict));
}

function writeMeasuredCosts(
  plan: VerifyPlan | null,
  shards: readonly ShardResult[]
): void {
  if (!plan) return;
  writeFileSync(
    MEASURED_COSTS_PATH,
    `${JSON.stringify(
      measuredCosts(
        plan.tasks,
        shards.flatMap((shard) => shard.tasks)
      ),
      null,
      2
    )}\n`
  );
}

function printOutcome(verdict: Verdict, why: readonly string[]): void {
  if (why.length)
    process.stdout.write(
      `\n${'!'.repeat(78)}\nWHY THIS RUN IS RED\n${why.map((line) => `  - ${line}`).join('\n')}\n${'!'.repeat(78)}\n\n`
    );
  for (const line of why)
    process.stdout.write(`::error title=Verify::${line}\n`);
  process.stdout.write(`${formatTable(verdict)}\n`);
  for (const suite of verdict.suites)
    for (const task of suite.failed)
      process.stdout.write(
        `::error title=${suite.name}::${task.taskId} ${task.reason}\n`
      );
}

function main(env: NodeJS.ProcessEnv): number {
  const { plan, shards } = readEvidence();
  const verdict = summarize({
    planned: plan?.tasks.map((task) => task.taskId) ?? [],
    shards,
    jobs: jobResults(
      {
        start: env['START_RESULT'],
        shards: env['SHARD_RESULT'],
      },
      plan && verifySchedule(plan)
    ),
  });
  const reports = activeProfile(env).reports;
  const why = shardFailureLines(shards);
  const markdown = `${why.length ? `## Why shards failed\n\n${why.map((line) => `- ${line}`).join('\n')}\n\n` : ''}${formatMarkdown(verdict, runUrlOf(env), reports)}`;
  mkdirSync(DIRECTORY, { recursive: true });
  writeReports(verdict, markdown, reports);
  writeMeasuredCosts(plan, shards);
  if (env['GITHUB_STEP_SUMMARY'])
    appendFileSync(env['GITHUB_STEP_SUMMARY'], markdown);
  printOutcome(verdict, why);
  return verdict.passed ? 0 : 1;
}

if (import.meta.main) process.exit(main(process.env));
