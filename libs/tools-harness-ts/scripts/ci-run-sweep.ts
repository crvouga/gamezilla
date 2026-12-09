#!/usr/bin/env bun
// @io-wall-ok clock process environment filesystem
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import {
  CI_FAILURE_LABEL,
  failureIssueTitle,
  issueAction,
  withRedHistory,
} from './ci-failure-issue';
import {
  jsonField,
  jsonString,
  requiredNumber,
  requiredString,
} from './json-fields';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export type Gh = (args: readonly string[]) => string;

export const SWEPT_WORKFLOWS: readonly string[] = [
  'deploy.yml',
  'infra.yml',
  'verify-nightly.yml',
  'health.yml',
  'ci-watchdog.yml',
];

export const RED_CONCLUSIONS: ReadonlySet<string> = new Set([
  'failure',
  'timed_out',
  'action_required',
  'startup_failure',
  'cancelled',
]);

export const PAUSE_HALT_MARKER = 'factory-paused label is active';

export const REPORT_SETTLE_MS = 15 * 60_000;

export const NIGHTLY_WORKFLOW = 'verify-nightly.yml';
export const NIGHTLY_EXPECTED_WITHIN_MS = 26 * 3_600_000;
export const NIGHTLY_ABSENCE_TITLE = 'Verify Nightly has not run on main';

export type CompletedRun = {
  readonly id: number;
  readonly attempt: number;
  readonly name: string;
  readonly conclusion: string;
  readonly headSha: string;
  readonly url: string;
  readonly updatedAt: string;
};

export type FailureIssue = {
  readonly number: string;
  readonly title: string;
  readonly state: string;
  readonly texts: readonly string[];
};

export type MissedReport = {
  readonly run: CompletedRun;
  readonly title: string;
  readonly openIssue: string | undefined;
};

export function mentionsRun(text: string, runId: number): boolean {
  return new RegExp(`/actions/runs/${String(runId)}(?!\\d)`).test(text);
}

export function missedFailureReport(
  latest: CompletedRun | undefined,
  issues: readonly FailureIssue[],
  nowMs: number
): MissedReport | undefined {
  if (latest === undefined || !RED_CONCLUSIONS.has(latest.conclusion))
    return undefined;
  if (nowMs - Date.parse(latest.updatedAt) < REPORT_SETTLE_MS) return undefined;
  const reported = issues.some((issue) =>
    issue.texts.some((text) => mentionsRun(text, latest.id))
  );
  if (reported) return undefined;
  const title = failureIssueTitle(latest.name);
  const open = issues.find(
    (issue) => issue.state === 'OPEN' && issue.title === title
  );
  return { run: latest, title, openIssue: open?.number };
}

export function nightlyAbsent(
  newestCreatedAt: string | undefined,
  nowMs: number
): boolean {
  return (
    newestCreatedAt === undefined ||
    nowMs - Date.parse(newestCreatedAt) > NIGHTLY_EXPECTED_WITHIN_MS
  );
}

export type FailedJob = {
  readonly id: number;
  readonly name: string;
  readonly conclusion: string;
  readonly url: string;
};

export function missedReportMarkdown(
  run: CompletedRun,
  failedJobs: readonly FailedJob[]
): string {
  return [
    `Run: ${run.url} (attempt ${String(run.attempt)})`,
    `Commit: ${run.headSha}`,
    `Conclusion: ${run.conclusion}`,
    '',
    ...failedJobs.map(
      (job) => `- [${job.name}](${job.url}): ${job.conclusion}`
    ),
    '',
    'Health found this run in the run history: its completion event filed no report. Read the linked job logs, fix the root cause in a pull request, and add regression coverage. Close this issue after verifying recovery.',
    '',
    `<!-- ci-failure-report:${String(run.id)}:${String(run.attempt)} -->`,
  ].join('\n');
}

export function nightlyAbsenceMarkdown(
  newestCreatedAt: string | undefined
): string {
  return [
    `## ❌ ${NIGHTLY_ABSENCE_TITLE}`,
    '',
    newestCreatedAt === undefined
      ? 'No Verify Nightly run on main exists.'
      : `The newest Verify Nightly run on main was created at ${newestCreatedAt}, more than ${String(NIGHTLY_EXPECTED_WITHIN_MS / 3_600_000)} hours ago.`,
    '',
    'Its schedule did not fire or the workflow is disabled. Check `gh workflow view verify-nightly.yml`, enable it if needed, and dispatch it with `gh workflow run verify-nightly.yml --ref main`. This issue closes when Health next sees a recent run.',
  ].join('\n');
}

function jsonLines(text: string): unknown[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line): unknown => JSON.parse(line));
}

const RUN_FIELDS =
  '{id, attempt: .run_attempt, name, conclusion, headSha: .head_sha, url: .html_url, updatedAt: .updated_at, createdAt: .created_at}';

function completedRunFrom(value: unknown): CompletedRun {
  return {
    id: requiredNumber(value, 'id'),
    attempt: requiredNumber(value, 'attempt'),
    name: requiredString(value, 'name'),
    conclusion: requiredString(value, 'conclusion'),
    headSha: requiredString(value, 'headSha'),
    url: requiredString(value, 'url'),
    updatedAt: requiredString(value, 'updatedAt'),
  };
}

type RunQuery = {
  readonly repo: string;
  readonly workflow: string;
  readonly completedOnly: boolean;
};

function newestRun<T>(
  gh: Gh,
  query: RunQuery,
  fromJson: (value: unknown) => T
): T | undefined {
  const { repo, workflow, completedOnly } = query;
  const [first] = jsonLines(
    gh([
      'api',
      '-X',
      'GET',
      `repos/${repo}/actions/workflows/${workflow}/runs`,
      '-f',
      'branch=main',
      ...(completedOnly ? ['-f', 'status=completed'] : []),
      '-f',
      'per_page=1',
      '--jq',
      `.workflow_runs[] | ${RUN_FIELDS} | tojson`,
    ])
  );
  return first === undefined ? undefined : fromJson(first);
}

function commentBodies(comments: unknown): string[] {
  if (!Array.isArray(comments)) return [];
  return comments.flatMap((entry: unknown) => {
    const body = jsonString(jsonField(entry, 'body'));
    return body === undefined ? [] : [body];
  });
}

function failureIssueFrom(value: unknown): FailureIssue {
  return {
    number: String(requiredNumber(value, 'number')),
    title: requiredString(value, 'title'),
    state: requiredString(value, 'state'),
    texts: [
      requiredString(value, 'body'),
      ...commentBodies(jsonField(value, 'comments')),
    ],
  };
}

export function failureIssues(gh: Gh, repo: string): readonly FailureIssue[] {
  const found: unknown = JSON.parse(
    gh([
      'issue',
      'list',
      '--repo',
      repo,
      '--state',
      'all',
      '--label',
      CI_FAILURE_LABEL,
      '--limit',
      '200',
      '--json',
      'number,title,state,body,comments',
    ]) || '[]'
  );
  if (!Array.isArray(found))
    throw new TypeError('gh issue list did not return a JSON array');
  return found.map((issue: unknown) => failureIssueFrom(issue));
}

function failedJobFrom(value: unknown): FailedJob {
  return {
    id: requiredNumber(value, 'id'),
    name: requiredString(value, 'name'),
    conclusion: requiredString(value, 'conclusion'),
    url: requiredString(value, 'url'),
  };
}

function failedJobs(gh: Gh, repo: string, run: CompletedRun): FailedJob[] {
  return jsonLines(
    gh([
      'api',
      '-X',
      'GET',
      `repos/${repo}/actions/runs/${String(run.id)}/jobs`,
      '-f',
      'filter=latest',
      '-f',
      'per_page=100',
      '--jq',
      '.jobs[] | {id, name, conclusion, url: .html_url} | tojson',
    ])
  )
    .map(failedJobFrom)
    .filter((job) => RED_CONCLUSIONS.has(job.conclusion));
}

export function haltedByPause(
  gh: Gh,
  repo: string,
  run: CompletedRun
): boolean {
  const jobs = failedJobs(gh, repo, run);
  return (
    jobs.length > 0 &&
    jobs.every((job) =>
      gh([
        'api',
        '-X',
        'GET',
        `repos/${repo}/check-runs/${String(job.id)}/annotations`,
        '--jq',
        '.[].message',
      ]).includes(PAUSE_HALT_MARKER)
    )
  );
}

function ensureLabel(gh: Gh, repo: string): void {
  gh([
    'label',
    'create',
    CI_FAILURE_LABEL,
    '--repo',
    repo,
    '--color',
    'b60205',
    '--description',
    'A workflow failed on main; the factory repairs it',
    '--force',
  ]);
}

function createIssue(
  gh: Gh,
  options: { repo: string; title: string; body: string; owner: string }
): void {
  ensureLabel(gh, options.repo);
  gh([
    'issue',
    'create',
    '--repo',
    options.repo,
    '--title',
    options.title,
    '--label',
    CI_FAILURE_LABEL,
    ...(options.owner ? ['--assignee', options.owner] : []),
    '--body',
    options.body,
  ]);
}

function fileMissedReport(
  gh: Gh,
  options: { repo: string; owner: string; report: MissedReport }
): void {
  const { repo, report } = options;
  const body = missedReportMarkdown(
    report.run,
    failedJobs(gh, repo, report.run)
  );
  if (report.openIssue === undefined)
    createIssue(gh, { repo, title: report.title, body, owner: options.owner });
  else
    gh(['issue', 'comment', report.openIssue, '--repo', repo, '--body', body]);
}

function syncNightlyAbsence(
  gh: Gh,
  options: {
    repo: string;
    owner: string;
    runUrl: string;
    issues: readonly FailureIssue[];
    nowMs: number;
  }
): string {
  const newest = newestRun(
    gh,
    { repo: options.repo, workflow: NIGHTLY_WORKFLOW, completedOnly: false },
    (run) => requiredString(run, 'createdAt')
  );
  const absent = nightlyAbsent(newest, options.nowMs);
  const open = options.issues.filter(
    (issue) => issue.state === 'OPEN' && issue.title === NIGHTLY_ABSENCE_TITLE
  );
  const action = issueAction(
    absent,
    open.map((issue) => issue.number)
  );
  const markdown = nightlyAbsenceMarkdown(newest);
  if (action.kind === 'create')
    createIssue(gh, {
      repo: options.repo,
      title: NIGHTLY_ABSENCE_TITLE,
      body: withRedHistory(markdown, null, options.runUrl),
      owner: options.owner,
    });
  else if (action.kind === 'update')
    gh([
      'issue',
      'edit',
      action.issue,
      '--repo',
      options.repo,
      '--body',
      withRedHistory(markdown, open[0]?.texts[0] ?? null, options.runUrl),
    ]);
  else if (action.kind === 'close')
    for (const issue of action.issues)
      gh([
        'issue',
        'close',
        issue,
        '--repo',
        options.repo,
        '--comment',
        `Verify Nightly ran on main at ${newest ?? 'an unknown time'}.`,
      ]);
  return `Verify Nightly: newest run on main created ${newest ?? 'never'}; absence issue ${action.kind}.`;
}

export function runSweep(options: {
  readonly gh: Gh;
  readonly repo: string;
  readonly owner: string;
  readonly runUrl: string;
  readonly nowMs: number;
}): readonly string[] {
  const { gh, repo, nowMs } = options;
  const issues = failureIssues(gh, repo);
  const lines = SWEPT_WORKFLOWS.map((workflow) => {
    const latest = newestRun(
      gh,
      { repo, workflow, completedOnly: true },
      completedRunFrom
    );
    const report = missedFailureReport(latest, issues, nowMs);
    if (report === undefined)
      return `${workflow}: newest completed run on main ${latest?.url ?? 'none'} (${latest?.conclusion ?? 'none'}) needs no new report.`;
    if (haltedByPause(gh, repo, report.run))
      return `${workflow}: newest completed run on main ${report.run.url} (${report.run.conclusion}) was halted by the factory-paused kill switch and needs no report.`;
    fileMissedReport(gh, { repo, owner: options.owner, report });
    return `${workflow}: reported ${report.run.url} (${report.run.conclusion}) on ${report.openIssue === undefined ? 'a new issue' : `issue #${report.openIssue}`}.`;
  });
  return [...lines, syncNightlyAbsence(gh, { ...options, issues })];
}

function ghCommand(args: readonly string[]): string {
  const result = spawnSync('gh', [...args], { encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(
      `gh ${args.slice(0, 4).join(' ')} failed: ${result.stderr}`
    );
  return result.stdout.trim();
}

function main(env: NodeJS.ProcessEnv): number {
  const repo = env['GITHUB_REPOSITORY'];
  if (!repo) throw new Error('GITHUB_REPOSITORY is required');
  const lines = runSweep({
    gh: ghCommand,
    repo,
    owner: env['CI_TRIAGE_OWNER'] ?? '',
    runUrl: `${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${repo}/actions/runs/${env['GITHUB_RUN_ID'] ?? ''}`,
    nowMs: Date.now(),
  });
  const report = lines.map((line) => `- ${line}`).join('\n');
  printLine(report);
  if (env['GITHUB_STEP_SUMMARY'])
    appendFileSync(
      env['GITHUB_STEP_SUMMARY'],
      `### CI run sweep\n\n${report}\n`
    );
  return 0;
}

if (import.meta.main) process.exit(main(process.env));
