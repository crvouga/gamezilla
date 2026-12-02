#!/usr/bin/env bun
// @io-wall-ok clock process environment filesystem
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { isJsonRecord } from './checked-json';

export type Gh = (args: readonly string[]) => string;

export const PRODUCTION_CHECK_JOB = 'health:prd';
export const CHECK_OWED_AFTER_MS = 36 * 3_600_000;

export type AdmissionInput = {
  readonly event: string;
  readonly activeReleases: number;
  readonly lastCheckStartedAt: string | undefined;
  readonly nowMs: number;
};

export type Admission = {
  readonly run: boolean;
  readonly reason: string;
};

export function healthAdmission(input: AdmissionInput): Admission {
  if (input.event !== 'schedule')
    return { run: true, reason: 'A requested check always runs.' };
  if (input.activeReleases === 0)
    return { run: true, reason: 'No Release is under way.' };
  const last = input.lastCheckStartedAt;
  if (
    last === undefined ||
    input.nowMs - Date.parse(last) >= CHECK_OWED_AFTER_MS
  )
    return {
      run: true,
      reason: `A Release is under way, but the last production check started ${last ?? 'never'}; yielding again would skip a second day, so this check runs.`,
    };
  return {
    run: false,
    reason: `A deploy is under way (${String(input.activeReleases)} run(s)); this scheduled check yields to it. The last production check started ${last}, so the next scheduled check runs even if a Release is under way.`,
  };
}

export type JobRecord = {
  readonly name: string;
  readonly conclusion: string | null;
  readonly startedAt: string | null;
};

export function executedCheckStart(
  jobs: readonly JobRecord[]
): string | undefined {
  const check = jobs.find(
    (job) =>
      job.name === PRODUCTION_CHECK_JOB &&
      job.conclusion !== null &&
      job.conclusion !== 'skipped' &&
      job.startedAt !== null
  );
  return check?.startedAt ?? undefined;
}

function jsonLines<T>(
  text: string,
  isItem: (value: unknown) => value is T
): readonly T[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const parsed: unknown = JSON.parse(line);
      if (!isItem(parsed)) {
        throw new Error(
          `gh returned a JSON line this check cannot read: ${line}`
        );
      }
      return parsed;
    });
}

function isStatusRecord(value: unknown): value is { readonly status: string } {
  return isJsonRecord(value) && typeof value['status'] === 'string';
}

function isRunRecord(value: unknown): value is { readonly id: number } {
  return isJsonRecord(value) && typeof value['id'] === 'number';
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isJobRecord(value: unknown): value is JobRecord {
  return (
    isJsonRecord(value) &&
    typeof value['name'] === 'string' &&
    isNullableString(value['conclusion']) &&
    isNullableString(value['startedAt'])
  );
}

export function activeReleases(gh: Gh, repo: string): number {
  return jsonLines(
    gh([
      'api',
      '-X',
      'GET',
      `repos/${repo}/actions/workflows/deploy.yml/runs`,
      '-f',
      'per_page=100',
      '--jq',
      '.workflow_runs[] | {status} | tojson',
    ]),
    isStatusRecord
  ).filter((run) => run.status !== 'completed').length;
}

export function lastCheckStartedAt(gh: Gh, repo: string): string | undefined {
  const runs = jsonLines(
    gh([
      'api',
      '-X',
      'GET',
      `repos/${repo}/actions/workflows/health.yml/runs`,
      '-f',
      'branch=main',
      '-f',
      'status=completed',
      '-f',
      'per_page=10',
      '--jq',
      '.workflow_runs[] | {id} | tojson',
    ]),
    isRunRecord
  );
  for (const run of runs) {
    const started = executedCheckStart(
      jsonLines(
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
          '.jobs[] | {name, conclusion, startedAt: .started_at} | tojson',
        ]),
        isJobRecord
      )
    );
    if (started !== undefined) return started;
  }
  return undefined;
}

export function admit(options: {
  readonly gh: Gh;
  readonly repo: string;
  readonly event: string;
  readonly nowMs: number;
}): Admission {
  if (options.event !== 'schedule')
    return healthAdmission({
      event: options.event,
      activeReleases: 0,
      lastCheckStartedAt: undefined,
      nowMs: options.nowMs,
    });
  const active = activeReleases(options.gh, options.repo);
  return healthAdmission({
    event: options.event,
    activeReleases: active,
    lastCheckStartedAt:
      active === 0 ? undefined : lastCheckStartedAt(options.gh, options.repo),
    nowMs: options.nowMs,
  });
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
  const admission = admit({
    gh: ghCommand,
    repo,
    event: env['GH_EVENT'] ?? '',
    nowMs: Date.now(),
  });
  process.stdout.write(`${admission.reason}\n`);
  if (env['GITHUB_STEP_SUMMARY'])
    appendFileSync(env['GITHUB_STEP_SUMMARY'], `${admission.reason}\n`);
  if (env['GITHUB_OUTPUT'])
    appendFileSync(env['GITHUB_OUTPUT'], `idle=${String(admission.run)}\n`);
  return 0;
}

if (import.meta.main) process.exit(main(process.env));
