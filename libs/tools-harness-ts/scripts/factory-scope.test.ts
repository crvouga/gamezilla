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

type Actor = { readonly login: string; readonly type?: string };

type ServerReview = {
  readonly state: string;
  readonly commit_id: string;
  readonly body?: string;
  readonly user?: Actor;
};

type ServerOptions = {
  readonly renamedFrom?: Readonly<Record<string, string>>;
  readonly user?: Actor;
  readonly autoMerge?: boolean;
  readonly commitMessages?: readonly string[];
  readonly paused?: boolean;
  readonly configText?: string;
  readonly labelEvents?: readonly {
    readonly event: string;
    readonly label?: { readonly name: string };
    readonly actor?: Actor;
  }[];
  readonly reviews?: readonly ServerReview[];
};

function defaultLabelEvents(input: ScopeInput, options: ServerOptions) {
  if (options.labelEvents !== undefined) return options.labelEvents;
  return input.labels.includes('allow-governance-change')
    ? [
        {
          event: 'labeled',
          label: { name: 'allow-governance-change' },
          actor: { login: 'crvouga', type: 'User' },
        },
      ]
    : [];
}

function mockGitHub(input: ScopeInput, options: ServerOptions, refs: string[]) {
  const user = options.user ?? { login: 'crvouga', type: 'User' };
  const renamedFrom = options.renamedFrom ?? {};
  const labelEvents = defaultLabelEvents(input, options);
  return {
    paginate: async (method: () => unknown) => method(),
    rest: {
      repos: {
        getContent: async (request: { ref: string; path: string }) => {
          refs.push(`${request.path}@${request.ref}`);
          return { data: options.configText ?? configText };
        },
      },
      issues: {
        listForRepo: () =>
          options.paused
            ? [{ number: 99, labels: [{ name: 'factory-paused' }] }]
            : [],
        listLabelsOnIssue: () => input.labels.map((name) => ({ name })),
        listEvents: () => labelEvents,
      },
      pulls: {
        get: async () => ({
          data: {
            number: 5,
            body: input.body,
            user,
            auto_merge: options.autoMerge ? { enabled_by: user } : null,
            head: { ref: input.headRef, sha: input.headSha ?? 'head' },
            base: { sha: 'base-sha' },
          },
        }),
        listFiles: () =>
          input.changedPaths.map((filename) => ({
            filename,
            previous_filename: renamedFrom[filename],
          })),
        listCommits: () =>
          (options.commitMessages ?? []).map((message) => ({
            commit: { message },
          })),
        listReviews: () => options.reviews ?? [],
      },
    },
  };
}

async function serverCheck(
  input: ScopeInput,
  options: ServerOptions = {}
): Promise<Run> {
  const user = options.user ?? { login: 'crvouga', type: 'User' };
  const refs: string[] = [];
  const outcome: { failed: string | undefined } = { failed: undefined };
  const github = mockGitHub(input, options, refs);
  const context = {
    repo: { owner: 'o', repo: 'r' },
    payload: {
      pull_request: {
        number: 5,
        body: input.body,
        user,
        auto_merge: options.autoMerge ? { enabled_by: user } : null,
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
    { renamedFrom: { 'apps/moved.yml': '.github/workflows/deploy.yml' } }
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

test('detects agent pull requests from commit trailers and bot authors', async () => {
  const byCommit = await serverCheck(
    {
      labels: [],
      headRef: 'disguised-branch',
      body: '',
      changedPaths: ['libs/auth-server-ts/src/login.ts'],
    },
    { commitMessages: ['fix\n\nFactory-Worker: worker@host'] }
  );
  expect(byCommit.failed).toContain('libs/auth-server-ts/src/login.ts');

  const byBot = await serverCheck(
    {
      labels: [],
      headRef: 'bot-branch',
      body: '',
      changedPaths: ['specs/runtime/request-success.openslo.yaml'],
    },
    { user: { login: 'gamezilla-worker[bot]', type: 'Bot' } }
  );
  expect(byBot.failed).toContain('specs/runtime/request-success.openslo.yaml');
});

test('blocks auto-merge and bot-applied governance labels on protected paths', async () => {
  const withAutoMerge = await serverCheck(
    {
      labels: ['agent-generated', 'allow-governance-change'],
      headRef: 'factory/issue-8',
      body: '',
      changedPaths: ['.github/workflows/deploy.yml'],
    },
    { autoMerge: true }
  );
  expect(withAutoMerge.failed).toContain('cannot use auto-merge');

  const botLabeled = await serverCheck(
    {
      labels: ['agent-generated', 'allow-governance-change'],
      headRef: 'factory/issue-9',
      body: '',
      changedPaths: ['libs/secrets-server-ts/src/env.ts'],
    },
    {
      labelEvents: [
        {
          event: 'labeled',
          label: { name: 'allow-governance-change' },
          actor: { login: 'github-actions[bot]', type: 'Bot' },
        },
      ],
    }
  );
  expect(botLabeled.failed).toContain('trusted human maintainer');
});

test('requires a current-head human approval for bot PRs changing protected paths', async () => {
  const baseInput: ScopeInput = {
    labels: ['agent-generated', 'allow-governance-change'],
    headRef: 'factory/issue-10',
    body: '',
    changedPaths: ['.github/workflows/deploy.yml'],
  };
  const botUser: Actor = { login: 'gamezilla-worker[bot]', type: 'Bot' };

  const unapproved = await serverCheck(baseInput, { user: botUser });
  expect(unapproved.failed).toContain('approving review');

  const staleReview = await serverCheck(baseInput, {
    user: botUser,
    reviews: [
      {
        state: 'APPROVED',
        commit_id: 'older-sha',
        user: { login: 'crvouga', type: 'User' },
      },
    ],
  });
  expect(staleReview.failed).toContain('approving review');

  const approved = await serverCheck(baseInput, {
    user: botUser,
    reviews: [
      {
        state: 'APPROVED',
        commit_id: 'head',
        user: { login: 'crvouga', type: 'User' },
      },
    ],
  });
  expect(approved.failed).toBeUndefined();
});

test('fails agent PRs when factory-paused is active', async () => {
  const input: ScopeInput = {
    labels: ['agent-generated'],
    headRef: 'factory/issue-11',
    body: '',
    changedPaths: ['apps/a/src/x.ts'],
  };
  const config = loadFactoryConfig(ROOT);
  expect(scopeViolations(config, { ...input, paused: true })).toHaveLength(1);
  const pausedRun = await serverCheck(input, { paused: true });
  expect(pausedRun.failed).toContain('factory is paused');
});

const REVIEWER_CONFIG = JSON.stringify({
  ...loadFactoryConfig(ROOT),
  reviewers: [
    { login: 'reviewer-codex', platform: 'paradev', vendor: 'openai' },
    { login: 'reviewer-same-plat', platform: 't3code', vendor: 'openai' },
    { login: 'reviewer-same-vend', platform: 'orca', vendor: 'anthropic' },
  ],
});

const TIER2_PR: ScopeInput = {
  labels: ['agent-generated'],
  headRef: 'factory/issue-12',
  headSha: 'head',
  author: 'worker-bot',
  body: [
    'Factory-Worker: worker-bot@t3code',
    'Factory-Platform: t3code',
    'Factory-CLI: claude',
    'Factory-Model: claude-sonnet-4-6',
    'Factory-Vendor: anthropic',
  ].join('\n'),
  changedPaths: ['libs/auth-server-ts/src/session.ts'],
};

test('rejects same-platform or same-vendor approvals on Tier 2 paths', async () => {
  const samePlat = await serverCheck(TIER2_PR, {
    configText: REVIEWER_CONFIG,
    reviews: [
      {
        state: 'APPROVED',
        commit_id: 'head',
        user: { login: 'reviewer-same-plat', type: 'User' },
        body: 'Factory-Reviewer-Platform: t3code\nFactory-Reviewer-Vendor: openai',
      },
    ],
  });
  expect(samePlat.failed).toContain('another platform and vendor');

  const sameVendor = await serverCheck(TIER2_PR, {
    configText: REVIEWER_CONFIG,
    reviews: [
      {
        state: 'APPROVED',
        commit_id: 'head',
        user: { login: 'reviewer-same-vend', type: 'User' },
        body: 'Factory-Reviewer-Platform: orca\nFactory-Reviewer-Vendor: anthropic',
      },
    ],
  });
  expect(sameVendor.failed).toContain('another platform and vendor');
});

test('allows Tier 2 auto-merge once an independent reviewer on another platform and vendor approves', async () => {
  const independent = await serverCheck(TIER2_PR, {
    configText: REVIEWER_CONFIG,
    autoMerge: true,
    reviews: [
      {
        state: 'APPROVED',
        commit_id: 'head',
        user: { login: 'reviewer-codex', type: 'User' },
        body: 'Factory-Reviewer-Platform: paradev\nFactory-Reviewer-Vendor: openai',
      },
    ],
  });
  expect(independent.failed).toBeUndefined();
});
