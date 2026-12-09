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

type MetadataOnlySpec = {
  readonly triggers: readonly string[];
  readonly job: string;
  readonly permissions: Readonly<Record<string, string>>;
};

const METADATA_ONLY: Readonly<Record<string, MetadataOnlySpec>> = {
  'ci-failure-issues.yml': {
    triggers: ['workflow_run'],
    job: 'ci-failure-issues',
    permissions: { issues: 'write', actions: 'read' },
  },
  'factory-scope.yml': {
    triggers: ['pull_request_target', 'pull_request_review', 'merge_group'],
    job: 'factory-scope',
    permissions: { contents: 'read', issues: 'read', 'pull-requests': 'read' },
  },
};

function assertMetadataOnly(workflow: Workflow, spec: MetadataOnlySpec): void {
  expect(keysOf(jsonField(workflow, 'on'))).toEqual([...spec.triggers]);
  expect(jsonField(workflow, 'permissions')).toEqual({ contents: 'none' });
  expect(keysOf(jsonField(workflow, 'jobs'))).toEqual([spec.job]);
  const job = jobNamed(workflow, spec.job);
  expect(jsonField(job, 'permissions')).toEqual(spec.permissions);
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

function assertMetadataOnlyReporter(workflow: Workflow): void {
  assertMetadataOnly(
    workflow,
    present(METADATA_ONLY['ci-failure-issues.yml'], 'reporter spec')
  );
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
    const metadataOnly = METADATA_ONLY[file];
    if (metadataOnly !== undefined) {
      assertMetadataOnly(workflow, metadataOnly);
      continue;
    }
    for (const trigger of privileged)
      expect(keysOf(jsonField(workflow, 'on')), file).not.toContain(trigger);
  }
});

test('no checkout persists the job token', () => {
  const persisting: string[] = [];
  for (const file of workflowFiles())
    for (const step of steps(file))
      if (
        jsonString(step['uses'])?.startsWith('actions/checkout@') &&
        jsonRecordField(step, 'with')?.['persist-credentials'] !== false
      )
        persisting.push(file);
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

test('the factory scope check cannot acquire or execute pull request code', () => {
  const spec = present(METADATA_ONLY['factory-scope.yml'], 'scope spec');
  const read = (): Workflow =>
    readYamlFixture(join(ROOT, '.github/workflows/factory-scope.yml'));
  assertMetadataOnly(read(), spec);
  const checkout = read();
  stepsIn(jobNamed(checkout, 'factory-scope')).push({
    uses: 'actions/checkout@' + 'a'.repeat(40),
  });
  expect(() => assertMetadataOnly(checkout, spec)).toThrow();
  const shell = read();
  present(
    stepsIn(jobNamed(shell, 'factory-scope'))[0],
    "shell.jobs['factory-scope'].steps[0]"
  )['run'] = 'bun install';
  expect(() => assertMetadataOnly(shell, spec)).toThrow();
  const writes = read();
  jobNamed(writes, 'factory-scope')['permissions'] = {
    contents: 'write',
    'pull-requests': 'read',
  };
  expect(() => assertMetadataOnly(writes, spec)).toThrow();
});
