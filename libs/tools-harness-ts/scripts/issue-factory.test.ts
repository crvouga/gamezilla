import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type BranchUpdate,
  type ChecksEvent,
  commandsForBackfill,
  commandsForChecks,
  commandsForIssue,
  commandsForPull,
  type DispatchCommand,
  type FactoryCommand,
  type FactoryGitHub,
  type IssueView,
  interpretBranchUpdate,
  type PullView,
  runIssueFactory,
} from './issue-factory';
import {
  createFactoryGitHub,
  githubPageUrl,
  nextPageUrl,
} from './issue-factory-cli';
import { CHECK_FAILURES, readFactoryEvent } from './issue-factory-parsers';
import {
  bodyWithClose,
  claimsIssue,
  FACTORY_BRANCH_PREFIX,
  FACTORY_LABEL,
  factoryIssueNumber,
} from './issue-factory-rules';

const REPO = 'acme/widgets';

function issue(overrides: Partial<IssueView> = {}): IssueView {
  return {
    number: 7,
    state: 'open',
    labels: [],
    updatedAt: '2026-12-05T00:00:00Z',
    ...overrides,
  };
}

function pull(overrides: Partial<PullView> = {}): PullView {
  return {
    number: 40,
    nodeId: 'PR_40',
    state: 'open',
    draft: false,
    labels: [FACTORY_LABEL],
    headRef: 'factory/issue-7-slug',
    headSha: 'abc123',
    headRepository: REPO,
    baseRepository: REPO,
    baseRef: 'main',
    body: 'Ship the fix.\n\nCloses #7\n',
    autoMerge: false,
    mergeableState: 'blocked',
    ...overrides,
  };
}

function commandsOf(commands: readonly FactoryCommand[]): string[] {
  return commands.map((command) => command.type);
}

function dispatches(
  commands: readonly FactoryCommand[]
): readonly DispatchCommand[] {
  return commands.flatMap((command) =>
    command.type === 'dispatch' ? [command] : []
  );
}

test('a factory branch names its issue and does not swallow a longer id', () => {
  expect(factoryIssueNumber('factory/issue-7')).toBe(7);
  expect(factoryIssueNumber('factory/issue-7-slug')).toBe(7);
  expect(factoryIssueNumber('factory/issue-70')).toBe(70);
  expect(factoryIssueNumber('factory/issue-7extra')).toBeUndefined();
  expect(factoryIssueNumber('feature/issue-7')).toBeUndefined();
});

test('an opened issue is dispatched once and a gated issue is not', () => {
  const opened = dispatches(commandsForIssue(issue(), 'opened', '', []));
  expect(opened).toEqual([
    {
      type: 'dispatch',
      issue: 7,
      delivery: 'issue-7-opened',
      reason: 'opened',
      coalesce: 'admit-7',
    },
  ]);
  for (const label of [
    'needs-human',
    'do-not-merge',
    'wontfix',
    'duplicate',
    'invalid',
    'question',
  ]) {
    expect(
      commandsForIssue(issue({ labels: [label] }), 'opened', '', [])
    ).toEqual([]);
  }
  expect(
    commandsForIssue(issue({ state: 'closed' }), 'opened', '', [])
  ).toEqual([]);
});

test('removing a gate label admits the issue and removing any other label does not', () => {
  expect(
    dispatches(commandsForIssue(issue(), 'unlabeled', 'question', [])).map(
      (command) => command.reason
    )
  ).toEqual(['unlabeled']);
  expect(commandsForIssue(issue(), 'unlabeled', 'bug', [])).toEqual([]);
});

test('a same-repository pull request claims its issue and a fork pull request does not', () => {
  expect(claimsIssue(pull(), 7)).toBe(true);
  expect(
    commandsForIssue(issue(), 'opened', '', [pull({ body: 'unrelated' })])
  ).toEqual([]);
  const fork = pull({
    headRepository: 'fork/widgets',
    body: 'Closes #7\n',
    headRef: 'factory/issue-7-slug',
  });
  expect(claimsIssue(fork, 7)).toBe(false);
  expect(commandsOf(commandsForIssue(issue(), 'opened', '', [fork]))).toEqual([
    'dispatch',
  ]);
});

test('a factory pull request arms squash auto-merge and records the closing keyword', () => {
  expect(
    commandsOf(commandsForPull(pull({ body: 'Ship it.\n' }), 'merge'))
  ).toEqual(['append-close', 'enable-auto-merge']);
  expect(bodyWithClose('Ship it.', 7)).toBe('Ship it.\n\nCloses #7\n');
  expect(commandsForPull(pull({ autoMerge: true }), 'merge')).toEqual([]);
  expect(commandsForPull(pull({ draft: true }), 'solve')).toEqual([]);
  expect(commandsForPull(pull({ baseRef: 'dev' }), 'solve')).toEqual([]);
  expect(commandsForPull(pull({ labels: ['do-not-merge'] }), 'solve')).toEqual(
    []
  );
  expect(
    commandsForPull(
      pull({
        labels: [],
        headRef: 'feature/not-factory',
        body: 'no close',
      }),
      'solve'
    )
  ).toEqual([]);
});

test('a behind factory pull request updates onto main and a conflict asks the solver', () => {
  expect(
    commandsOf(commandsForPull(pull({ mergeableState: 'behind' }), 'solve'))
  ).toEqual(['update-branch']);
  const dirty = commandsForPull(pull({ mergeableState: 'dirty' }), 'solve');
  expect(commandsOf(dirty)).toEqual(['dispatch']);
  expect(dispatches(dirty)[0]?.reason).toBe('conflict');
  expect(
    commandsOf(commandsForPull(pull({ mergeableState: 'dirty' }), 'merge'))
  ).toEqual([]);
});

test('failed factory checks wake the solver and a green or foreign suite does not', () => {
  const failed: ChecksEvent = {
    kind: 'checks-failed',
    headBranch: 'factory/issue-7-slug',
    headSha: 'abc123',
    conclusion: 'failure',
    sameRepository: true,
  };
  expect(dispatches(commandsForChecks(failed, issue(), []))[0]?.delivery).toBe(
    'check-abc123'
  );
  expect(
    commandsForChecks({ ...failed, conclusion: 'success' }, issue(), [])
  ).toEqual([]);
  expect(
    commandsForChecks({ ...failed, sameRepository: false }, issue(), [])
  ).toEqual([]);
  expect(
    commandsForChecks(failed, issue(), [pull({ labels: ['needs-human'] })])
  ).toEqual([]);
  expect(CHECK_FAILURES).toContain('timed_out');
});

test('maintenance admits only open issues that no same-repository pull request claims', () => {
  const pulls = [
    pull(),
    pull({
      number: 41,
      headRef: 'docs',
      body: 'Closes #8\n',
      labels: [],
    }),
  ];
  const admitted = dispatches(
    commandsForBackfill(
      [
        issue(),
        issue({ number: 8 }),
        issue({ number: 9, labels: ['question'] }),
      ],
      pulls,
      '99',
      'backfill'
    )
  );
  expect(admitted.map((command) => command.issue)).toEqual([]);
  const open = dispatches(
    commandsForBackfill([issue({ number: 11 })], pulls, '99', 'manual')
  );
  expect(open.map((command) => command.coalesce)).toEqual(['manual-11-99']);
});

test('branch update treats a conflict as a conflict and an up-to-date branch as current', () => {
  expect(interpretBranchUpdate(202, '')).toBe('updated');
  expect(
    interpretBranchUpdate(422, 'merge conflict between base and head')
  ).toBe('conflict');
  expect(
    interpretBranchUpdate(422, 'There are no new commits on the base branch.')
  ).toBe('current');
  expect(interpretBranchUpdate(403, 'Resource not accessible')).toBeUndefined();
});

test('the next GitHub page stays on the API host', () => {
  const link =
    '<https://api.github.com/repos/acme/widgets/issues?page=2>; rel="next"';
  expect(nextPageUrl(link)).toBe(
    'https://api.github.com/repos/acme/widgets/issues?page=2'
  );
  expect(githubPageUrl(link)).toBe(nextPageUrl(link));
  expect(() =>
    githubPageUrl('<https://example.test/next>; rel="next"')
  ).toThrow('left the API host');
});

test('a solved issue posts only the issue id and withholds the GitHub token', async () => {
  const calls: {
    url: string;
    authorization: string | undefined;
    body: string;
  }[] = [];
  const github = createFactoryGitHub({
    repository: REPO,
    token: 'ghs_secret',
    webhook: 'https://factory.example.test/hook',
    writeLine: () => undefined,
    fetch: (url, init) => {
      calls.push({
        url,
        authorization: init.headers['authorization'],
        body: init.body ?? '',
      });
      if (url.startsWith('https://api.github.com'))
        return Promise.resolve({ status: 200, text: '[]', link: null });
      return Promise.resolve({ status: 204, text: '', link: null });
    },
  });
  await runIssueFactory(
    readFactoryEvent(
      'issues',
      {
        action: 'opened',
        issue: {
          number: 7,
          state: 'open',
          labels: [],
          updated_at: '2026-12-05T00:00:00Z',
        },
      },
      REPO
    ),
    github,
    'solve',
    '5'
  );
  const hook = calls.find(
    (call) => call.url === 'https://factory.example.test/hook'
  );
  expect(hook?.authorization).toBeUndefined();
  expect(JSON.parse(hook?.body ?? '{}')).toMatchObject({
    action: 'solve-issue',
    repository: REPO,
    issue: 7,
    delivery: 'issue-7-opened',
  });
  expect(calls.some((call) => call.body.includes('ghs_secret'))).toBe(false);
});

test('a conflict after update dispatches the solver and does not auto-merge', async () => {
  const done: string[] = [];
  const github: FactoryGitHub = {
    listOpenIssues: () => Promise.resolve([]),
    listOpenPulls: () => Promise.resolve([]),
    getPull: () => Promise.resolve(pull({ mergeableState: 'behind' })),
    getIssue: () => Promise.resolve(issue()),
    setBody: () => Promise.resolve(),
    updateBranch: () => {
      done.push('update');
      return Promise.resolve('conflict' satisfies BranchUpdate);
    },
    enableAutoMerge: () => {
      done.push('merge');
      return Promise.resolve();
    },
    dispatch: (command) => {
      done.push(command.reason);
      return Promise.resolve();
    },
  };
  await runIssueFactory(
    { kind: 'pull', pull: pull({ mergeableState: 'behind' }) },
    github,
    'solve',
    '5'
  );
  expect(done).toEqual(['update', 'conflict']);
});

test('an up-to-date branch enables squash auto-merge when the update reports current', async () => {
  const done: string[] = [];
  const github: FactoryGitHub = {
    listOpenIssues: () => Promise.resolve([]),
    listOpenPulls: () => Promise.resolve([]),
    getPull: () => Promise.resolve(pull({ mergeableState: 'behind' })),
    getIssue: () => Promise.resolve(issue()),
    setBody: () => Promise.resolve(),
    updateBranch: () => Promise.resolve('current'),
    enableAutoMerge: () => {
      done.push('merge');
      return Promise.resolve();
    },
    dispatch: () => Promise.resolve(),
  };
  await runIssueFactory(
    { kind: 'pull', pull: pull({ mergeableState: 'behind' }) },
    github,
    'merge',
    '5'
  );
  expect(done).toEqual(['merge']);
});

test('individual factory work starts from GitHub events and withholds the webhook on pull requests', () => {
  const workflow = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/issue-factory.yml'),
    'utf8'
  );
  expect(workflow).not.toMatch(/^\s*schedule:/m);
  expect(workflow).not.toContain('cron:');
  expect(workflow).toContain('labeled, unlabeled');
  expect(workflow).toContain(FACTORY_BRANCH_PREFIX);
  expect(workflow).toContain(FACTORY_LABEL);
  expect(workflow).toContain(
    "github.event_name != 'pull_request' && secrets.ISSUE_FACTORY_WEBHOOK"
  );
  expect(workflow).toContain('# zizmor: ignore[secrets-outside-env]');
  expect(
    readFileSync(join(import.meta.dirname, 'issue-factory-cli.ts'), 'utf8')
  ).toContain('mergeMethod:SQUASH');
});
