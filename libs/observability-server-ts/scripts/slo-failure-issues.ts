#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import type { WorkItem, WorkItemsDocument } from '../src/alert-work-items';
import { isWorkItemsDocument } from '../src/alert-work-items-render';
import {
  formatSloIssue,
  planSloIssues,
  sloIssueTitle,
  sloItemIsPage,
} from '../src/slo-failure-issues';
import type { SloRun } from '../src/slo-issue-plan';
import {
  closeSloIssue,
  describeSloIssue,
  editSloIssue,
  ensureSloLabels,
  listSloIssues,
  openSloIssue,
} from './slo-issue-github';

const REPO_ROOT = resolve(import.meta.dir, '../../..');

type Target = {
  readonly repository: string;
  readonly owner: string;
  readonly run: SloRun;
  readonly document: WorkItemsDocument;
};

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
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

function sync(target: Target): void {
  const { repository, owner } = target;
  const plan = planSloIssues({
    document: target.document,
    open: listSloIssues(repository, 'open'),
    closed: listSloIssues(repository, 'closed'),
    nowMs: wallClock.now(),
  });
  if (plan.create.length > 0) ensureSloLabels(repository);
  for (const item of plan.create)
    openSloIssue({
      repository,
      owner,
      title: sloIssueTitle(item),
      body: bodyOf(target, item, null),
      page: sloItemIsPage(item),
    });
  for (const { issue, value } of plan.update)
    editSloIssue({
      repository,
      issue,
      page: sloItemIsPage(value),
      body: bodyOf(target, value, issue.body),
    });
  for (const issue of plan.close)
    closeSloIssue({
      repository,
      issue,
      comment: `Health found \`${describeSloIssue(issue)}\` met again: ${target.run.url}`,
    });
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
