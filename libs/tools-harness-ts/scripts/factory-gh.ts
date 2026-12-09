import {
  arrayOf,
  checked,
  isAny,
  isSafeInteger,
  isString,
  objectOf,
} from './checked-shape';
import {
  isPullRequestEntry,
  jsonLines,
  PULL_FIELDS,
  toChangedPaths,
  toComment,
  toIssue,
  toPull,
  toReview,
} from './factory-gh-parse';
import type { FactoryGitHub, NewPull, NewReview } from './factory-github';
import { CommandError, type Runner, runChecked, tail } from './factory-shell';

const REPO = 'repos/{owner}/{repo}';

const isNumbered = objectOf({ number: isSafeInteger });

const isRef = objectOf({ ref: isString, object: objectOf({ sha: isString }) });

const isGitCommit = objectOf({
  sha: isString,
  tree: objectOf({ sha: isString }),
  committer: objectOf({ date: isString }),
});

const isRuleList = arrayOf(objectOf({ type: isString }));

function isMissing(error: unknown): boolean {
  return (
    error instanceof CommandError &&
    /HTTP 404|HTTP 422|Not Found|does not exist/i.test(error.result.stderr)
  );
}

type Tools = {
  readonly run: Runner;
  readonly gh: (args: readonly string[], input?: string) => Promise<string>;
  readonly api: (path: string, ...flags: readonly string[]) => Promise<string>;
  readonly json: (path: string) => Promise<unknown>;
  readonly send: (
    method: string,
    path: string,
    body: unknown
  ) => Promise<unknown>;
  readonly list: (path: string) => Promise<readonly unknown[]>;
  readonly ignoreMissing: (work: Promise<unknown>) => Promise<void>;
  readonly orMissing: <T>(work: () => Promise<T>) => Promise<T | undefined>;
};

function tools(run: Runner): Tools {
  const gh = (args: readonly string[], input?: string) =>
    runChecked(run, 'gh', args, input === undefined ? {} : { input });
  const api = (path: string, ...flags: readonly string[]) =>
    gh(['api', path, ...flags]);
  const orMissing = async <T>(
    work: () => Promise<T>
  ): Promise<T | undefined> => {
    try {
      return await work();
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  };
  return {
    run,
    gh,
    api,
    json: async (path) => JSON.parse(await api(path)),
    send: async (method, path, body) =>
      JSON.parse(
        await gh(
          ['api', '-X', method, path, '--input', '-'],
          JSON.stringify(body)
        )
      ),
    list: async (path) =>
      jsonLines(await api(path, '--paginate', '--jq', '.[] | tojson')),
    ignoreMissing: async (work) => {
      await orMissing(() => work);
    },
    orMissing,
  };
}

function issueMethods(t: Tools) {
  const issues = async (query: string) =>
    (await t.list(`${REPO}/issues?per_page=100&${query}`))
      .filter((entry) => !isPullRequestEntry(entry))
      .map(toIssue);
  return {
    viewer: async () => (await t.api('user', '--jq', '.login')).trim(),
    canPush: async () =>
      (await t.api(REPO, '--jq', '.permissions.push')).trim() === 'true',
    openIssues: () => issues('state=open'),
    issuesSince: (iso: string) =>
      issues(`state=all&since=${encodeURIComponent(iso)}`),
    issue: async (number: number) =>
      toIssue(await t.json(`${REPO}/issues/${String(number)}`)),
    createIssue: async (issue: {
      title: string;
      body: string;
      labels: readonly string[];
    }) =>
      checked(
        isNumbered,
        await t.send('POST', `${REPO}/issues`, issue),
        'an issue'
      ).number,
    closeIssue: async (number: number) => {
      await t.send('PATCH', `${REPO}/issues/${String(number)}`, {
        state: 'closed',
        state_reason: 'completed',
      });
    },
  };
}

function commentMethods(t: Tools) {
  return {
    comments: async (number: number) =>
      (
        await t.list(`${REPO}/issues/${String(number)}/comments?per_page=100`)
      ).map(toComment),
    comment: (id: number) =>
      t.orMissing(async () =>
        toComment(await t.json(`${REPO}/issues/comments/${String(id)}`))
      ),
    createComment: async (number: number, body: string) =>
      toComment(
        await t.send('POST', `${REPO}/issues/${String(number)}/comments`, {
          body,
        })
      ).id,
    updateComment: async (id: number, body: string) => {
      await t.send('PATCH', `${REPO}/issues/comments/${String(id)}`, { body });
    },
  };
}

function labelMethods(t: Tools) {
  return {
    addLabels: async (number: number, labels: readonly string[]) => {
      if (labels.length > 0)
        await t.send('POST', `${REPO}/issues/${String(number)}/labels`, {
          labels,
        });
    },
    removeLabel: (number: number, label: string) =>
      t.ignoreMissing(
        t.api(
          `${REPO}/issues/${String(number)}/labels/${encodeURIComponent(label)}`,
          '-X',
          'DELETE'
        )
      ),
    labels: async () =>
      (
        await t.api(
          `${REPO}/labels?per_page=100`,
          '--paginate',
          '--jq',
          '.[].name'
        )
      )
        .split('\n')
        .filter((line) => line !== ''),
    createLabel: async (label: {
      name: string;
      color: string;
      description: string;
    }) => {
      await t.send('POST', `${REPO}/labels`, label);
    },
  };
}

async function createRef(
  t: Tools,
  branch: string,
  sha: string
): Promise<'created' | 'exists'> {
  try {
    await t.send('POST', `${REPO}/git/refs`, {
      ref: `refs/heads/${branch}`,
      sha,
    });
    return 'created';
  } catch (error) {
    if (
      error instanceof CommandError &&
      /Reference already exists/i.test(error.result.stderr)
    )
      return 'exists';
    throw error;
  }
}

function refMethods(t: Tools) {
  return {
    branchHead: (branch: string) =>
      t.orMissing(async () => {
        const ref = checked(
          isRef,
          await t.json(`${REPO}/git/ref/heads/${branch}`),
          'a ref'
        );
        const commit = checked(
          isGitCommit,
          await t.json(`${REPO}/git/commits/${ref.object.sha}`),
          'a commit'
        );
        return {
          sha: commit.sha,
          tree: commit.tree.sha,
          date: commit.committer.date,
        };
      }),
    createCommit: async (commit: {
      message: string;
      tree: string;
      parents: readonly string[];
    }) =>
      checked(
        isGitCommit,
        await t.send('POST', `${REPO}/git/commits`, commit),
        'a commit'
      ).sha,
    createBranch: (branch: string, sha: string) => createRef(t, branch, sha),
    deleteBranch: (branch: string) =>
      t.ignoreMissing(
        t.api(`${REPO}/git/refs/heads/${branch}`, '-X', 'DELETE')
      ),
    branches: async (prefix: string) =>
      checked(
        arrayOf(isRef),
        await t.json(`${REPO}/git/matching-refs/heads/${prefix}`),
        'refs'
      ).map((ref) => ({
        branch: ref.ref.replace(/^refs\/heads\//, ''),
        sha: ref.object.sha,
      })),
  };
}

async function failedLog(t: Tools, url: string): Promise<string> {
  const runId = /\/actions\/runs\/(\d+)/.exec(url)?.[1];
  if (runId === undefined) return '';
  const result = await t.run('gh', ['run', 'view', runId, '--log-failed']);
  return tail(result.status === 0 ? result.stdout : result.stderr, 12_000);
}

function pullActionMethods(t: Tools) {
  return {
    enableAutoMerge: async (number: number, deleteBranch: boolean) => {
      await t.gh([
        'pr',
        'merge',
        String(number),
        '--auto',
        '--squash',
        ...(deleteBranch ? ['--delete-branch'] : []),
      ]);
    },
    disableAutoMerge: async (number: number) => {
      try {
        await t.gh(['pr', 'merge', String(number), '--disable-auto']);
      } catch (error) {
        if (
          !(
            error instanceof CommandError &&
            /auto-merge|not enabled|already/i.test(error.result.stderr)
          )
        )
          throw error;
      }
    },
    mergeQueueEnabled: async (branch: string) =>
      checked(
        isRuleList,
        await t.json(`${REPO}/rules/branches/${branch}`),
        'branch rules'
      ).some((rule) => rule.type === 'merge_queue'),
    closePull: async (number: number) => {
      await t.send('PATCH', `${REPO}/pulls/${String(number)}`, {
        state: 'closed',
      });
    },
    updateBranch: async (number: number) => {
      await t.api(`${REPO}/pulls/${String(number)}/update-branch`, '-X', 'PUT');
    },
  };
}

function pullReviewMethods(t: Tools) {
  return {
    pullFiles: async (number: number) =>
      [
        ...new Set(
          (
            await t.list(`${REPO}/pulls/${String(number)}/files?per_page=100`)
          ).flatMap(toChangedPaths)
        ),
      ].sort(),
    pullDiff: (number: number) => t.gh(['pr', 'diff', String(number)]),
    pullReviews: async (number: number) =>
      (
        await t.list(`${REPO}/pulls/${String(number)}/reviews?per_page=100`)
      ).map(toReview),
    submitReview: async (number: number, review: NewReview) => {
      await t.send('POST', `${REPO}/pulls/${String(number)}/reviews`, {
        commit_id: review.commitId,
        event: review.event,
        body: review.body,
      });
    },
  };
}

function pullMethods(t: Tools) {
  return {
    ...pullActionMethods(t),
    ...pullReviewMethods(t),
    openPulls: async () =>
      checked(
        arrayOf(isAny),
        JSON.parse(
          await t.gh([
            'pr',
            'list',
            '--state',
            'open',
            '--limit',
            '200',
            '--json',
            PULL_FIELDS,
          ])
        ),
        'gh pr list'
      ).map(toPull),
    pull: async (number: number) =>
      toPull(
        JSON.parse(
          await t.gh(['pr', 'view', String(number), '--json', PULL_FIELDS])
        )
      ),
    createPull: async (pull: NewPull) =>
      checked(
        isNumbered,
        await t.send('POST', `${REPO}/pulls`, pull),
        'a pull request'
      ).number,
    failedLog: (url: string) => failedLog(t, url),
  };
}

export function ghGitHub(run: Runner): FactoryGitHub {
  const t = tools(run);
  return {
    ...issueMethods(t),
    ...commentMethods(t),
    ...labelMethods(t),
    ...refMethods(t),
    ...pullMethods(t),
  };
}
