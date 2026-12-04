#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import {
  type FailedCheck,
  failedChecks,
  syncCheckIssues,
} from './ci-check-issues';
import { failureIssueTitle, fileFailureIssue } from './ci-failure-issue';
import type { Verdict } from './verify-verdict';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export type JobResults = Readonly<Record<string, { readonly result?: string }>>;

export type JobVerdict = { readonly job: string; readonly result: string };

const GREEN = new Set(['success', 'skipped']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isJobResults(value: unknown): value is JobResults {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (job) =>
        isRecord(job) &&
        (job['result'] === undefined || typeof job['result'] === 'string')
    )
  );
}

function isVerdict(value: unknown): value is Verdict {
  return (
    isRecord(value) &&
    typeof value['passed'] === 'boolean' &&
    Array.isArray(value['suites']) &&
    Array.isArray(value['jobs']) &&
    typeof value['failures'] === 'number'
  );
}

function parseChecked<Value>(
  text: string,
  isExpected: (value: unknown) => value is Value,
  what: string
): Value {
  const parsed: unknown = JSON.parse(text);
  if (!isExpected(parsed)) throw new Error(`${what} is not the expected shape`);
  return parsed;
}

export function jobVerdicts(needs: JobResults): readonly JobVerdict[] {
  return Object.entries(needs).map(([job, value]) => ({
    job,
    result: value.result ?? 'missing',
  }));
}

export function redJobs(
  verdicts: readonly JobVerdict[]
): readonly JobVerdict[] {
  return verdicts.filter((verdict) => !GREEN.has(verdict.result));
}

export function formatWorkflowMarkdown(input: {
  readonly workflow: string;
  readonly verdicts: readonly JobVerdict[];
  readonly url: string;
  readonly sha: string;
  readonly checksWithoutPass?: readonly FailedCheck[];
}): string {
  const red = redJobs(input.verdicts);
  const checks = input.checksWithoutPass ?? [];
  const failing = checks.filter((check) => check.reason === 'failed');
  const incomplete = checks.length - failing.length;
  return [
    `## ${red.length === 0 ? '✅' : '❌'} ${input.workflow}`,
    '',
    `Commit \`${input.sha}\`. Logs and artifacts: ${input.url}`,
    '',
    '| Job | Result |',
    '|---|---|',
    ...input.verdicts.map(
      (verdict) =>
        `| \`${verdict.job}\` | ${GREEN.has(verdict.result) ? verdict.result.toUpperCase() : `**${verdict.result}**`} |`
    ),
    '',
    ...(incomplete
      ? [
          `Checks without a completed result: ${incomplete}. See the verification log for their names.`,
          '',
        ]
      : []),
    ...(failing.length === 0
      ? []
      : [
          'Failing checks:',
          '',
          ...failing.map(({ taskId }) => `- \`${taskId}\``),
          '',
        ]),
    ...(red.length === 0
      ? []
      : [
          'Read the red job’s log (not its name), fix the root cause on one pull request, and add the verification that would have caught it (`/ci-workflows-green`). This issue closes when the next run on main passes. Grafana retains the same verdict without push notifications.',
          '',
        ]),
  ].join('\n');
}

function readVerdict(path: string | undefined): Verdict | null {
  if (!path || !existsSync(path)) return null;
  return parseChecked(readFileSync(path, 'utf8'), isVerdict, path);
}

type RunContext = {
  readonly workflow: string;
  readonly repository: string;
  readonly url: string;
  readonly sha: string;
  readonly owner: string;
  readonly verdictPath: string | undefined;
};

function runContext(env: NodeJS.ProcessEnv): RunContext {
  const repository = env['GITHUB_REPOSITORY'] ?? '';
  return {
    workflow: env['CI_WORKFLOW']?.trim() || 'CI',
    repository,
    url: `${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${repository}/actions/runs/${env['GITHUB_RUN_ID'] ?? ''}`,
    sha: env['GITHUB_SHA'] ?? '',
    owner: env['CI_TRIAGE_OWNER'] ?? '',
    verdictPath: env['CI_VERDICT_PATH'],
  };
}

function writeStepOutputs(
  env: NodeJS.ProcessEnv,
  markdown: string,
  red: readonly JobVerdict[]
): void {
  if (env['GITHUB_STEP_SUMMARY'])
    appendFileSync(env['GITHUB_STEP_SUMMARY'], markdown);
  if (env['GITHUB_OUTPUT'])
    appendFileSync(
      env['GITHUB_OUTPUT'],
      `passed=${String(red.length === 0)}\n`
    );
}

function reportJobs(
  workflow: string,
  verdicts: readonly JobVerdict[],
  red: readonly JobVerdict[]
): void {
  for (const verdict of red)
    printLine(`::error title=${workflow} · ${verdict.job}::${verdict.result}`);
  printLine(
    red.length === 0
      ? `${workflow}: every job passed`
      : `${workflow}: ${red.length} of ${verdicts.length} jobs did not pass`
  );
}

function fileWorkflowIssue(
  context: RunContext,
  markdown: string,
  red: readonly JobVerdict[]
): void {
  const action = fileFailureIssue({
    repository: context.repository,
    title: failureIssueTitle(context.workflow),
    markdown,
    red: red.length > 0,
    owner: context.owner,
    runUrl: context.url,
  });
  printLine(`${context.workflow}: issue ${action.kind}`);
}

function fileCheckIssues(context: RunContext, verdict: Verdict | null): void {
  if (verdict === null) {
    if (context.verdictPath)
      printLine(
        `::warning title=${context.workflow}::No verification verdict was retained; check issues are unchanged`
      );
    return;
  }
  const plan = syncCheckIssues({
    repository: context.repository,
    verdict,
    run: { url: context.url, sha: context.sha },
    owner: context.owner,
  });
  printLine(
    `${context.workflow}: check issues — ${plan.create.length} opened, ${plan.update.length} updated, ${plan.close.length} closed, ${plan.overflow.length} left to the workflow issue`
  );
}

function main(env: NodeJS.ProcessEnv): number {
  const context = runContext(env);
  const verdicts = jobVerdicts(
    parseChecked(env['NEEDS'] ?? '{}', isJobResults, 'NEEDS')
  );
  const red = redJobs(verdicts);
  const verdict = readVerdict(context.verdictPath);
  const markdown = formatWorkflowMarkdown({
    workflow: context.workflow,
    verdicts,
    url: context.url,
    sha: context.sha,
    checksWithoutPass: verdict ? failedChecks(verdict) : [],
  });
  writeStepOutputs(env, markdown, red);
  reportJobs(context.workflow, verdicts, red);
  if (env['GITHUB_REF'] === 'refs/heads/main') {
    fileWorkflowIssue(context, markdown, red);
    fileCheckIssues(context, verdict);
  }
  return 0;
}

if (import.meta.main) process.exit(main(process.env));
