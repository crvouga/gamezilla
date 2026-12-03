#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import {
  AUTHORIZATION_LABEL,
  authorizedByAdmin,
  BUDGET_FILE,
  guardViolations,
  type HeadCommit,
  type LabelEvent,
} from './ci-budget-guard';
import { type CiBudgets, parseCiBudgets } from './ci-budgets';
import {
  asBoolean,
  asRecord,
  asString,
  optionalField,
  requiredField,
} from './json-checks';
import type { JsonRecord } from './json-fields';
import type { WorkflowSources } from './workflow-budget-policy';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export type Gh = (args: readonly string[]) => string;

const RAW = ['-H', 'Accept: application/vnd.github.raw'];

function lines(text: string): readonly string[] {
  return text.split('\n').filter((line) => line.trim().length > 0);
}

export function changedFiles(
  gh: Gh,
  repo: string,
  pull: string
): readonly string[] {
  return lines(
    gh([
      'api',
      '--paginate',
      `repos/${repo}/pulls/${pull}/files`,
      '--jq',
      '.[] | .filename, (.previous_filename // empty)',
    ])
  );
}

function rawFile(gh: Gh, repo: string, sha: string, path: string): string {
  return gh(['api', ...RAW, `repos/${repo}/contents/${path}?ref=${sha}`]);
}

export function headWorkflows(
  gh: Gh,
  repo: string,
  sha: string
): WorkflowSources {
  const names = lines(
    gh([
      'api',
      `repos/${repo}/contents/.github/workflows?ref=${sha}`,
      '--jq',
      '.[] | select(.name | endswith(".yml")) | .name',
    ])
  );
  return Object.fromEntries(
    names.map((name) => [
      name,
      rawFile(gh, repo, sha, `.github/workflows/${name}`),
    ])
  );
}

export function labelEvents(
  gh: Gh,
  repo: string,
  pull: string
): readonly LabelEvent[] {
  return lines(
    gh([
      'api',
      '--paginate',
      `repos/${repo}/issues/${pull}/events`,
      '--jq',
      `.[] | select(.event == "labeled" or .event == "unlabeled") | select(.label.name == "${AUTHORIZATION_LABEL}") | {event, actor: .actor.login, at: .created_at} | tojson`,
    ])
  ).map((line) => labelEventOf(JSON.parse(line)));
}

function labelEventOf(value: unknown): LabelEvent {
  const record = asRecord(value, 'label event');
  return {
    event: requiredField(record, 'event', asString, 'label event'),
    actor: requiredField(record, 'actor', asString, 'label event'),
    at: requiredField(record, 'at', asString, 'label event'),
  };
}

function isAdmin(gh: Gh, repo: string, login: string): boolean {
  const permission = gh([
    'api',
    `repos/${repo}/collaborators/${login}/permission`,
    '--jq',
    '.permission',
  ]).trim();
  return permission === 'admin';
}

function login(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return value === null
    ? undefined
    : optionalField(record, key, asString, 'head commit');
}

function headCommitOf(value: unknown): HeadCommit {
  const record = asRecord(value, 'head commit');
  return {
    committedAt: requiredField(record, 'committedAt', asString, 'head commit'),
    verified: requiredField(record, 'verified', asBoolean, 'head commit'),
    reason: requiredField(record, 'reason', asString, 'head commit'),
    committer: login(record, 'committer'),
    author: login(record, 'author'),
  };
}

export function headCommit(gh: Gh, repo: string, sha: string): HeadCommit {
  return headCommitOf(
    JSON.parse(
      gh([
        'api',
        `repos/${repo}/commits/${sha}`,
        '--jq',
        '{committedAt: .commit.committer.date, verified: .commit.verification.verified, reason: .commit.verification.reason, committer: .committer.login, author: .author.login} | tojson',
      ])
    )
  );
}

export function authorization(
  gh: Gh,
  repo: string,
  pull: string,
  sha: string
): boolean {
  const events = labelEvents(gh, repo, pull);
  const head = headCommit(gh, repo, sha);
  const logins = new Set([
    ...events.map((event) => event.actor),
    ...(head.author === undefined ? [] : [head.author]),
    ...(head.committer === undefined ? [] : [head.committer]),
  ]);
  const adminActors = new Set(
    [...logins].filter((login) => isAdmin(gh, repo, login))
  );
  return authorizedByAdmin({ events, adminActors, head });
}

export function runGuard(options: {
  readonly gh: Gh;
  readonly repo: string;
  readonly pull: string;
  readonly headSha: string;
  readonly base: CiBudgets;
}): readonly string[] {
  const { gh, repo, pull, headSha, base } = options;
  const head = parseCiBudgets(rawFile(gh, repo, headSha, BUDGET_FILE));
  return guardViolations({
    base,
    head,
    changedFiles: changedFiles(gh, repo, pull),
    headWorkflows: headWorkflows(gh, repo, headSha),
    authorized: authorization(gh, repo, pull, headSha),
  });
}

function ghCommand(args: readonly string[]): string {
  const result = spawnSync('gh', [...args], { encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(
      `gh ${args.slice(0, 3).join(' ')} failed: ${result.stderr}`
    );
  return result.stdout;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (value === undefined || value === '')
    throw new Error(`${name} is required`);
  return value;
}

function main(): number {
  const base = parseCiBudgets(
    readFileSync(new URL('../ci-budgets.json', import.meta.url), 'utf8')
  );
  const violations = runGuard({
    gh: ghCommand,
    repo: required('GITHUB_REPOSITORY'),
    pull: required('PR_NUMBER'),
    headSha: required('HEAD_SHA'),
    base,
  });
  const report =
    violations.length === 0
      ? 'CI performance budgets are intact.'
      : [
          'CI performance budgets are not intact:',
          ...violations.map((v) => `- ${v}`),
        ].join('\n');
  printLine(report);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary !== undefined && summary !== '')
    appendFileSync(summary, `${report}\n`);
  return violations.length === 0 ? 0 : 1;
}

if (import.meta.main) {
  process.exit(main());
}
