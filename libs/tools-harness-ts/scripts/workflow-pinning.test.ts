import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');

function workflowFiles(): string[] {
  const files = readdirSync(join(ROOT, '.github/workflows')).map((file) =>
    join(ROOT, '.github/workflows', file)
  );
  const actions = join(ROOT, '.github/actions');
  for (const entry of readdirSync(actions, { recursive: true }))
    if (/(^|\/)action\.ya?ml$/.test(String(entry).replaceAll('\\', '/')))
      files.push(join(actions, String(entry)));
  return files;
}

// The repository is public: a moved tag on a third-party action would run new
// code with this repository's OIDC token and secrets. Every action outside
// this repository is pinned to a full commit SHA, with its release as a
// comment so an update is readable (and Dependabot keeps both in step).
test('every action from outside this repository is pinned to a commit SHA', () => {
  const unpinned: string[] = [];
  let external = 0;
  for (const file of workflowFiles())
    for (const match of readFileSync(file, 'utf8').matchAll(
      /^\s*(?:-\s*)?uses:\s*(\S+)(.*)$/gm
    )) {
      const ref = match[1]!;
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

type Step = { run?: unknown; uses?: string; with?: Record<string, unknown> };

function steps(file: string): Step[] {
  const parsed = Bun.YAML.parse(readFileSync(file, 'utf8')) as {
    jobs?: Record<string, { steps?: Step[] }>;
    runs?: { steps?: Step[] };
  };
  return [
    ...Object.values(parsed.jobs ?? {}).flatMap((job) => job.steps ?? []),
    ...(parsed.runs?.steps ?? []),
  ];
}

// Nothing reaches a step's shell through an expression: a value a step needs
// comes in through `env:`, so no text (a contributor's title, branch name or
// commit message included) is ever spliced into a script.
test('no run step interpolates an expression into its script', () => {
  const offenders: string[] = [];
  for (const file of workflowFiles())
    for (const step of steps(file))
      if (typeof step.run === 'string' && step.run.includes('${{'))
        offenders.push(`${file}: ${step.run.split('\n')[0]}`);
  expect(offenders).toEqual([]);
});

type CompletionReporter = {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<
    string,
    {
      permissions: Record<string, string>;
      steps: Step[];
    }
  >;
};

function assertMetadataOnlyReporter(workflow: CompletionReporter): void {
  expect(Object.keys(workflow.on)).toEqual(['workflow_run']);
  expect(workflow.permissions).toEqual({ contents: 'none' });
  expect(Object.keys(workflow.jobs)).toEqual(['ci-failure-issues']);
  const job = workflow.jobs['ci-failure-issues']!;
  expect(job.permissions).toEqual({ issues: 'write', actions: 'read' });
  expect(job.steps).toHaveLength(1);
  const step = job.steps[0]!;
  expect(step.run).toBeUndefined();
  expect(step.uses).toMatch(/^actions\/github-script@[0-9a-f]{40}$/);
  const script = step.with?.['script'];
  expect(typeof script).toBe('string');
  if (typeof script !== 'string') throw new Error('Missing metadata reporter');
  expect(script).not.toContain('${{');
  expect(script).not.toMatch(
    /\b(?:require|import|eval|Function|exec|spawn|fetch)\b|process\.(?!env\b)/
  );
}

// A trigger that runs with this repository's privileges on behalf of a fork
// (`pull_request_target`, `workflow_run`, comment and review events) would put
// untrusted code next to secrets. Pull requests use `pull_request`, which
// gives a fork no secret and no OIDC token. The completion reporter alone
// may read run metadata, with no source checkout or run-controlled execution.
test('no workflow has a privileged trigger a fork can start', () => {
  const privileged = [
    'pull_request_target',
    'workflow_run',
    'issue_comment',
    'pull_request_review',
    'pull_request_review_comment',
  ];
  for (const file of readdirSync(join(ROOT, '.github/workflows'))) {
    const workflow = Bun.YAML.parse(
      readFileSync(join(ROOT, '.github/workflows', file), 'utf8')
    ) as CompletionReporter;
    if (file === 'ci-failure-issues.yml') {
      assertMetadataOnlyReporter(workflow);
      continue;
    }
    for (const trigger of privileged)
      expect(Object.keys(workflow.on), file).not.toContain(trigger);
  }
});

// A checkout that keeps the job token in `.git/config` hands it to every
// later step, including dependency scripts. No job pushes with git.
test('no checkout persists the job token', () => {
  const persisting: string[] = [];
  for (const file of workflowFiles())
    for (const step of steps(file))
      if (
        step.uses?.startsWith('actions/checkout@') &&
        step.with?.['persist-credentials'] !== false
      )
        persisting.push(file);
  expect(persisting).toEqual([]);
});

// regression: pr-hygiene-conflict-human-hold
test('automated workflows leave merge-hold labels to the PR owner and maintainer', () => {
  for (const file of workflowFiles())
    for (const step of steps(file))
      if (typeof step.run === 'string')
        expect(step.run).not.toMatch(
          /--(?:add|remove)-label\s+['"]?(?:needs-human|do-not-merge)/
        );
});

// regression: metadata-reporter-blocks-diagnostics
test('completion reporting cannot acquire source or execute run-controlled code', () => {
  const read = (): CompletionReporter =>
    Bun.YAML.parse(
      readFileSync(
        join(ROOT, '.github/workflows/ci-failure-issues.yml'),
        'utf8'
      )
    ) as CompletionReporter;
  assertMetadataOnlyReporter(read());
  const checkout = read();
  checkout.jobs['ci-failure-issues']!.steps.push({
    uses: 'actions/checkout@' + 'a'.repeat(40),
  });
  expect(() => assertMetadataOnlyReporter(checkout)).toThrow();
  const shell = read();
  shell.jobs['ci-failure-issues']!.steps[0]!.run = 'echo untrusted';
  expect(() => assertMetadataOnlyReporter(shell)).toThrow();
  const execution = read();
  execution.jobs['ci-failure-issues']!.steps[0]!.with = {
    script:
      "require('child_process').exec(context.payload.workflow_run.head_branch)",
  };
  expect(() => assertMetadataOnlyReporter(execution)).toThrow();
  const permissions = read();
  permissions.permissions = { contents: 'write' };
  expect(() => assertMetadataOnlyReporter(permissions)).toThrow();
});
