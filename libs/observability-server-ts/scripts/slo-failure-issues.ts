#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import type { WorkItem, WorkItemsDocument } from '../src/alert-work-items';
import { isWorkItemsDocument } from '../src/alert-work-items-render';
import {
  FACTORY_READY_LABEL,
  formatSloIssue,
  planSloIssues,
  SLO_FAILURE_LABEL,
  type SloIssue,
  type SloRun,
  sloIssueId,
  sloIssueTitle,
} from '../src/slo-failure-issues';

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const LIST_LIMIT = '200';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function gh(args: readonly string[], input?: string): string {
  const run = spawnSync('gh', args, { encoding: 'utf8', input });
  if (run.status !== 0)
    throw new Error(
      `gh ${args[0] ?? ''} ${args[1] ?? ''} failed: ${run.stderr}`
    );
  return run.stdout.trim();
}

function dirArg(argv: readonly string[]): string {
  const at = argv.indexOf('--dir');
  const given = at === -1 ? undefined : argv[at + 1];
  return resolve(REPO_ROOT, given ?? '.cache/health-alerts');
}

function readDocument(dir: string): WorkItemsDocument | null {
  const file = resolve(dir, 'work-items.json');
  if (!existsSync(file)) return null;
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  return isWorkItemsDocument(parsed) ? parsed : null;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function listIssues(repository: string, state: 'open' | 'closed'): SloIssue[] {
  const parsed: unknown = JSON.parse(
    gh([
      'issue',
      'list',
      '--repo',
      repository,
      '--state',
      state,
      '--label',
      SLO_FAILURE_LABEL,
      '--limit',
      LIST_LIMIT,
      '--json',
      'number,body,closedAt',
    ]) || '[]'
  );
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry: unknown) => {
    if (!isRecord(entry)) return [];
    const { number, body, closedAt } = entry;
    if (typeof number !== 'number' || typeof body !== 'string') return [];
    return [
      {
        number,
        body,
        closedAtMs: typeof closedAt === 'string' ? Date.parse(closedAt) : null,
      },
    ];
  });
}

function ensureLabel(repository: string): void {
  gh([
    'label',
    'create',
    SLO_FAILURE_LABEL,
    '--repo',
    repository,
    '--color',
    'B60205',
    '--description',
    'An objective is failing in production; the factory repairs it',
    '--force',
  ]);
}

type Target = {
  readonly repository: string;
  readonly owner: string;
  readonly run: SloRun;
  readonly document: WorkItemsDocument;
};

function bodyOf(
  target: Target,
  item: WorkItem,
  previous: string | null
): string {
  return formatSloIssue({
    item,
    run: target.run,
    previous,
    generatedAt: target.document.generatedAt,
  });
}

function openIssue(target: Target, item: WorkItem): void {
  gh(
    [
      'issue',
      'create',
      '--repo',
      target.repository,
      '--title',
      sloIssueTitle(item),
      '--label',
      SLO_FAILURE_LABEL,
      '--label',
      FACTORY_READY_LABEL,
      ...(target.owner === '' ? [] : ['--assignee', target.owner]),
      '--body-file',
      '-',
    ],
    bodyOf(target, item, null)
  );
}

function refreshIssue(target: Target, issue: SloIssue, item: WorkItem): void {
  gh(
    [
      'issue',
      'edit',
      String(issue.number),
      '--repo',
      target.repository,
      '--body-file',
      '-',
    ],
    bodyOf(target, item, issue.body)
  );
}

function closeIssue(target: Target, issue: SloIssue): void {
  gh([
    'issue',
    'close',
    String(issue.number),
    '--repo',
    target.repository,
    '--reason',
    'completed',
    '--comment',
    `Health found \`${sloIssueId(issue.body) ?? 'this objective'}\` met again: ${target.run.url}`,
  ]);
}

function sync(target: Target): void {
  const { repository } = target;
  const plan = planSloIssues({
    document: target.document,
    open: listIssues(repository, 'open'),
    closed: listIssues(repository, 'closed'),
    nowMs: wallClock.now(),
  });
  if (plan.create.length > 0) ensureLabel(repository);
  for (const item of plan.create) openIssue(target, item);
  for (const { issue, item } of plan.update) refreshIssue(target, issue, item);
  for (const issue of plan.close) closeIssue(target, issue);
  for (const item of plan.recentlyResolved)
    printLine(
      `slo issues: ${item.id} is failing, but its issue closed recently; not queued again yet`
    );
  for (const item of plan.overflow)
    printLine(
      `::warning title=SLO issues::${item.id} is failing but the open SLO issue cap is reached; see the Health work items`
    );
  printLine(
    `slo issues: ${plan.create.length} opened, ${plan.update.length} updated, ${plan.close.length} closed, ${plan.recentlyResolved.length} held, ${plan.overflow.length} over the cap`
  );
}

function main(env: NodeJS.ProcessEnv): void {
  const document = readDocument(dirArg(process.argv.slice(2)));
  if (document === null) {
    printLine(
      '::warning title=SLO issues::No work items were written, so no SLO issue was changed'
    );
    return;
  }
  if (document.environments.length === 0) {
    printLine(
      '::warning title=SLO issues::Health measured no environment, so no SLO issue was changed'
    );
    return;
  }
  const repository = env['GITHUB_REPOSITORY'] ?? '';
  if (repository === '') throw new Error('GITHUB_REPOSITORY is not set');
  sync({
    repository,
    owner: env['CI_TRIAGE_OWNER'] ?? '',
    run: {
      url: `${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${repository}/actions/runs/${env['GITHUB_RUN_ID'] ?? ''}`,
      sha: env['GITHUB_SHA'] ?? '',
    },
    document,
  });
}

try {
  main(process.env);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  printLine(`::error title=SLO issues::${message}`);
  process.exitCode = 1;
}
