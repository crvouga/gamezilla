import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  arrayOf,
  checked,
  isAny,
  isString,
  objectOf,
  optional,
  recordOf,
} from './checked-shape';
import { loadFactoryConfig } from './factory-config';
import { type ScopeInput, scopeViolations } from './factory-scope';

const ROOT = join(import.meta.dirname, '../../..');

const workflow = checked(
  objectOf({
    jobs: recordOf(
      objectOf({
        steps: arrayOf(objectOf({ with: optional(recordOf(isAny)) })),
      })
    ),
  }),
  Bun.YAML.parse(
    readFileSync(join(ROOT, '.github/workflows/factory-scope.yml'), 'utf8')
  ),
  'factory-scope.yml'
);

const script = checked(
  isString,
  present(
    present(workflow.jobs['factory-scope'], 'factory-scope job').steps[0],
    'factory-scope step'
  ).with?.['script'],
  'the factory-scope script'
);

const configText = readFileSync(
  join(ROOT, 'libs/tools-harness-ts/factory/config.json'),
  'utf8'
);

type Run = { readonly failed: string | undefined; readonly refs: string[] };

async function serverCheck(
  input: ScopeInput,
  renamedFrom: Readonly<Record<string, string>> = {}
): Promise<Run> {
  const refs: string[] = [];
  const outcome: { failed: string | undefined } = { failed: undefined };
  const github = {
    paginate: async (method: () => unknown) => method(),
    rest: {
      repos: {
        getContent: async (request: { ref: string; path: string }) => {
          refs.push(`${request.path}@${request.ref}`);
          return { data: configText };
        },
      },
      issues: {
        listLabelsOnIssue: () => input.labels.map((name) => ({ name })),
      },
      pulls: {
        listFiles: () =>
          input.changedPaths.map((filename) => ({
            filename,
            previous_filename: renamedFrom[filename],
          })),
      },
    },
  };
  const context = {
    repo: { owner: 'o', repo: 'r' },
    payload: {
      pull_request: {
        number: 5,
        body: input.body,
        head: { ref: input.headRef, sha: 'head' },
        base: { sha: 'base-sha' },
      },
    },
  };
  const core = {
    setFailed: (message: string) => {
      outcome.failed = message;
    },
    info: () => undefined,
  };
  await runInNewContext(`(async () => {${script}})()`, {
    github,
    context,
    core,
  });
  return { failed: outcome.failed, refs };
}

const CASES: readonly (readonly [string, ScopeInput])[] = [
  [
    'a human pull request touching workflows',
    {
      labels: [],
      headRef: 'feature',
      body: '',
      changedPaths: ['.github/workflows/deploy.yml'],
    },
  ],
  [
    'an agent pull request touching product code',
    {
      labels: ['agent-generated'],
      headRef: 'factory/issue-3',
      body: '',
      changedPaths: ['apps/product-ts/src/a.ts'],
    },
  ],
  [
    'an agent pull request touching a workflow',
    {
      labels: ['agent-generated'],
      headRef: 'x',
      body: '',
      changedPaths: ['.github/workflows/factory-scope.yml', 'apps/a.ts'],
    },
  ],
  [
    'a factory branch without the agent label',
    {
      labels: [],
      headRef: 'factory/issue-9',
      body: '',
      changedPaths: ['libs/infra-shared-ts/tofu/a.tf'],
    },
  ],
  [
    'a worker trailer without label or branch',
    {
      labels: [],
      headRef: 'sneaky',
      body: 'text\nFactory-Worker: a@b',
      changedPaths: ['bun.lock'],
    },
  ],
  [
    'an agent pull request editing the factory config',
    {
      labels: ['agent-generated'],
      headRef: 'factory/issue-1',
      body: '',
      changedPaths: ['libs/tools-harness-ts/factory/config.json'],
    },
  ],
  [
    'an allowed governance change',
    {
      labels: ['agent-generated', 'allow-governance-change'],
      headRef: 'factory/issue-2',
      body: '',
      changedPaths: ['.github/workflows/deploy.yml'],
    },
  ],
];

test.each(CASES)('agrees with the local check for %s', async (_name, input) => {
  const config = loadFactoryConfig(ROOT);
  const local = scopeViolations(config, input);
  const server = await serverCheck(input);
  expect(server.failed !== undefined).toBe(local.length > 0);
});

test('reads its rules from the base commit, never the pull request head', async () => {
  const run = await serverCheck(
    CASES[1]?.[1] ?? { labels: [], headRef: '', body: '', changedPaths: [] }
  );
  expect(run.refs).toEqual([
    'libs/tools-harness-ts/factory/config.json@base-sha',
  ]);
});

test('blocks moving a protected file out of a protected path', async () => {
  const run = await serverCheck(
    {
      labels: ['agent-generated'],
      headRef: 'factory/issue-4',
      body: '',
      changedPaths: ['apps/moved.yml'],
    },
    { 'apps/moved.yml': '.github/workflows/deploy.yml' }
  );
  expect(run.failed).toContain('.github/workflows/deploy.yml');
});

test('names the protected paths and the label that would allow them', async () => {
  const run = await serverCheck(
    CASES[2]?.[1] ?? { labels: [], headRef: '', body: '', changedPaths: [] }
  );
  expect(run.failed).toBe(
    'An agent pull request changed protected paths without the allow-governance-change label: .github/workflows/factory-scope.yml'
  );
});
