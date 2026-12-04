import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isJsonRecord, jsonField } from './json-fields';

const WORKFLOWS = join(import.meta.dirname, '../../../.github/workflows');
const LOCAL_PREFIX = './.github/workflows/';
const RANK: Record<string, number> = { none: 0, read: 1, write: 2 };

type Permissions = Record<string, string> | string | undefined;
type Job = { uses?: string; permissions?: Permissions };
type Workflow = { permissions?: Permissions; jobs: Record<string, Job> };

function isPermissions(value: unknown): value is Permissions {
  return (
    value === undefined ||
    typeof value === 'string' ||
    (isJsonRecord(value) &&
      Object.values(value).every((level) => typeof level === 'string'))
  );
}

function isJob(value: unknown): value is Job {
  const uses = jsonField(value, 'uses');
  return (
    isJsonRecord(value) &&
    (uses === undefined || typeof uses === 'string') &&
    isPermissions(jsonField(value, 'permissions'))
  );
}

function isWorkflow(value: unknown): value is Workflow {
  const jobs = jsonField(value, 'jobs');
  return (
    isJsonRecord(value) &&
    isPermissions(jsonField(value, 'permissions')) &&
    isJsonRecord(jobs) &&
    Object.values(jobs).every(isJob)
  );
}

function load(file: string): Workflow {
  const parsed: unknown = Bun.YAML.parse(
    readFileSync(join(WORKFLOWS, file), 'utf8')
  );
  if (!isWorkflow(parsed))
    throw new TypeError(`${file} has an unexpected workflow shape`);
  return parsed;
}

function scopes(workflow: Workflow, job: Job): Record<string, string> {
  const declared = job.permissions ?? workflow.permissions ?? {};
  if (typeof declared === 'string') {
    throw new Error(`shorthand permissions (${declared}) are not compared`);
  }
  return declared;
}

type CallSite = {
  readonly file: string;
  readonly jobId: string;
  readonly caller: Workflow;
  readonly job: Job;
};

function calledShortfalls(site: CallSite, calledFile: string): string[] {
  const { file, jobId, caller, job } = site;
  const called = load(calledFile);
  const granted = scopes(caller, job);
  return Object.entries(called.jobs).flatMap(([calledId, calledJob]) =>
    Object.entries(scopes(called, calledJob)).flatMap(([scope, level]) => {
      const have = granted[scope] ?? 'none';
      return (RANK[have] ?? 0) < (RANK[level] ?? 0)
        ? [
            `${file} ${jobId} grants ${scope}: ${have}, but ${calledFile} ${calledId} needs ${scope}: ${level}`,
          ]
        : [];
    })
  );
}

function shortfalls(): string[] {
  return readdirSync(WORKFLOWS)
    .filter((f) => f.endsWith('.yml'))
    .flatMap((file) => {
      const caller = load(file);
      return Object.entries(caller.jobs).flatMap(([jobId, job]) => {
        if (job.uses?.startsWith(LOCAL_PREFIX) !== true) return [];
        const calledFile = job.uses.slice(LOCAL_PREFIX.length);
        return calledShortfalls({ file, jobId, caller, job }, calledFile);
      });
    });
}

// regression: reusable-workflow-caller-permission-shortfall
test('a workflow grants every scope the workflow it calls asks for', () => {
  expect(shortfalls()).toEqual([]);
});
