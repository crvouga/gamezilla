import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  isJsonRecord,
  jsonField,
  jsonRecordField,
  jsonString,
} from './json-fields';
import { type Fixture, isFixtureRecord, readYamlFixture } from './yaml-fixture';

const ROOT = join(import.meta.dirname, '../../..');

function workflowYamlNames(): string[] {
  return readdirSync(join(ROOT, '.github/workflows')).filter((file) =>
    /\.ya?ml$/.test(file)
  );
}

function workflowFiles(): string[] {
  const files = workflowYamlNames().map((file) =>
    join(ROOT, '.github/workflows', file)
  );
  const actions = join(ROOT, '.github/actions');
  for (const entry of readdirSync(actions, { recursive: true }))
    if (/(^|\/)action\.ya?ml$/.test(String(entry).replaceAll('\\', '/')))
      files.push(join(actions, String(entry)));
  return files;
}

test('every action from outside this repository is pinned to a commit SHA', () => {
  const unpinned: string[] = [];
  let external = 0;
  for (const file of workflowFiles())
    for (const match of readFileSync(file, 'utf8').matchAll(
      /^\s*(?:-\s*)?uses:\s*(\S+)(.*)$/gm
    )) {
      const ref = present(match[1], 'match[1]');
      if (ref.startsWith('./')) continue;
      external += 1;
      if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref))
        unpinned.push(`${file}: ${ref}`);
      else if (!/^\s+# v\d+(\.\d+)*$/.test(match[2] ?? ''))
        unpinned.push(`${file}: ${ref} needs a "# vX.Y.Z" comment`);
    }
  expect(external).toBeGreaterThan(0);
  expect(unpinned).toEqual([]);
});

type Step = Fixture & { run?: unknown; with?: unknown };

type Workflow = Fixture & { permissions?: unknown };

function isStepList(value: unknown): value is Step[] {
  return Array.isArray(value) && value.every(isFixtureRecord);
}

function stepsIn(owner: unknown): Step[] {
  const steps = jsonField(owner, 'steps');
  return isStepList(steps) ? steps : [];
}

function steps(file: string): Step[] {
  const parsed = readYamlFixture(file);
  const jobs = jsonRecordField(parsed, 'jobs') ?? {};
  return [
    ...Object.values(jobs).flatMap(stepsIn),
    ...stepsIn(jsonField(parsed, 'runs')),
  ];
}

function keysOf(value: unknown): string[] {
  return isJsonRecord(value) ? Object.keys(value) : [];
}

function jobNamed(workflow: Workflow, id: string): Fixture {
  return present(
    jsonRecordField(jsonField(workflow, 'jobs'), id),
    `workflow.jobs['${id}']`
  );
}

function assertMetadataOnlyReporter(workflow: Workflow): void {
  expect(keysOf(jsonField(workflow, 'on'))).toEqual(['workflow_run']);
  expect(jsonField(workflow, 'permissions')).toEqual({ contents: 'none' });
  expect(keysOf(jsonField(workflow, 'jobs'))).toEqual(['ci-failure-issues']);
  const job = jobNamed(workflow, 'ci-failure-issues');
  expect(jsonField(job, 'permissions')).toEqual({
    issues: 'write',
    actions: 'read',
  });
  expect(stepsIn(job)).toHaveLength(1);
  const step = present(stepsIn(job)[0], 'job.steps[0]');
  expect(step['run']).toBeUndefined();
  expect(step['uses']).toMatch(/^actions\/github-script@[0-9a-f]{40}$/);
  const script = jsonString(jsonRecordField(step, 'with')?.['script']);
  expect(typeof script).toBe('string');
  if (script === undefined) throw new Error('Missing metadata reporter');
  expect(script).not.toContain('${{');
  expect(script).not.toMatch(
    /\b(?:require|import|eval|Function|exec|spawn|fetch)\b|process\.(?!env\b)/
  );
}

function assertBaseOnlyGuard(workflow: Workflow): void {
  expect(keysOf(jsonField(workflow, 'on'))).toEqual(['pull_request_target']);
  expect(jsonField(workflow, 'permissions')).toEqual({ contents: 'read' });
  expect(keysOf(jsonField(workflow, 'jobs'))).toEqual(['budget-guard']);
  const job = jobNamed(workflow, 'budget-guard');
  expect(jsonField(job, 'permissions')).toEqual({
    contents: 'read',
    'pull-requests': 'read',
    issues: 'read',
  });
  for (const step of stepsIn(job)) {
    const uses = jsonString(step['uses']);
    if (uses?.startsWith('actions/checkout@')) {
      const withBlock = jsonRecordField(step, 'with');
      expect(withBlock?.['ref']).toBeUndefined();
      expect(withBlock?.['repository']).toBeUndefined();
      expect(withBlock?.['persist-credentials']).toBe(false);
    }
    const run = jsonString(step['run']);
    if (run !== undefined) expect(run).not.toContain('${{');
    expect(JSON.stringify(step)).not.toContain('secrets.');
    expect(JSON.stringify(step)).not.toMatch(/head\.(?:ref|repo)/);
  }
}

test('no workflow has a privileged trigger a fork can start', () => {
  const privileged = [
    'pull_request_target',
    'workflow_run',
    'issue_comment',
    'pull_request_review',
    'pull_request_review_comment',
  ];
  for (const file of workflowYamlNames()) {
    const workflow = readYamlFixture(join(ROOT, '.github/workflows', file));
    if (file === 'ci-failure-issues.yml') {
      assertMetadataOnlyReporter(workflow);
      continue;
    }
    if (file === 'ci-budget-guard.yml') {
      assertBaseOnlyGuard(workflow);
      continue;
    }
    for (const trigger of privileged)
      expect(keysOf(jsonField(workflow, 'on')), file).not.toContain(trigger);
  }
});

function isGhAwLockFile(file: string): boolean {
  return (
    file.endsWith('.lock.yml') &&
    readFileSync(file, 'utf8').startsWith('# gh-aw-metadata: ')
  );
}

function jobStepEntries(file: string): { jobId: string; step: Step }[] {
  const parsed = readYamlFixture(file);
  const jobs = jsonRecordField(parsed, 'jobs') ?? {};
  return [
    ...Object.entries(jobs).flatMap(([jobId, job]) =>
      stepsIn(job).map((step) => ({ jobId, step }))
    ),
    ...stepsIn(jsonField(parsed, 'runs')).map((step) => ({
      jobId: 'runs',
      step,
    })),
  ];
}

test('no checkout persists the job token', () => {
  const persisting: string[] = [];
  for (const file of workflowFiles()) {
    const ghAw = isGhAwLockFile(file);
    for (const { jobId, step } of jobStepEntries(file)) {
      if (ghAw && jobId === 'safe_outputs') continue;
      if (
        jsonString(step['uses'])?.startsWith('actions/checkout@') &&
        jsonRecordField(step, 'with')?.['persist-credentials'] !== false
      )
        persisting.push(`${file}:${jobId}`);
    }
  }
  expect(persisting).toEqual([]);
});

// regression: pr-hygiene-conflict-human-hold
test('automated workflows leave merge-hold labels to the PR owner and maintainer', () => {
  for (const file of workflowFiles())
    for (const step of steps(file)) {
      const run = jsonString(step['run']);
      if (run !== undefined)
        expect(run).not.toMatch(
          /--(?:add|remove)-label\s+['"]?(?:needs-human|do-not-merge)/
        );
    }
});

// regression: metadata-reporter-blocks-diagnostics
test('completion reporting cannot acquire source or execute run-controlled code', () => {
  const read = (): Workflow =>
    readYamlFixture(join(ROOT, '.github/workflows/ci-failure-issues.yml'));
  assertMetadataOnlyReporter(read());
  const checkout = read();
  stepsIn(jobNamed(checkout, 'ci-failure-issues')).push({
    uses: 'actions/checkout@' + 'a'.repeat(40),
  });
  expect(() => assertMetadataOnlyReporter(checkout)).toThrow();
  const shell = read();
  present(
    stepsIn(jobNamed(shell, 'ci-failure-issues'))[0],
    "shell.jobs['ci-failure-issues'].steps[0]"
  )['run'] = 'echo untrusted';
  expect(() => assertMetadataOnlyReporter(shell)).toThrow();
  const execution = read();
  present(
    stepsIn(jobNamed(execution, 'ci-failure-issues'))[0],
    "execution.jobs['ci-failure-issues'].steps[0]"
  )['with'] = {
    script:
      "require('child_process').exec(context.payload.workflow_run.head_branch)",
  };
  expect(() => assertMetadataOnlyReporter(execution)).toThrow();
  const permissions = read();
  permissions['permissions'] = { contents: 'write' };
  expect(() => assertMetadataOnlyReporter(permissions)).toThrow();
});
