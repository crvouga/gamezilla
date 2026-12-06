// @io-wall-ok environment network process
import {
  autoMergeFailureIsDone,
  type DispatchCommand,
  type FactoryGitHub,
  type FactoryPass,
  type IssueView,
  interpretBranchUpdate,
  runIssueFactory,
} from './issue-factory';
import {
  readFactoryEvent,
  readListedIssue,
  readPayloadText,
  readPull,
} from './issue-factory-parsers';

const API = 'https://api.github.com';
const PAGE_CAP = 10;
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;

export type FactoryResponse = {
  readonly status: number;
  readonly text: string;
  readonly link: string | null;
};

export type FactoryFetch = (
  url: string,
  init: {
    readonly method: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: string;
  }
) => Promise<FactoryResponse>;

export type FactoryIo = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly readText: (path: string) => string;
  readonly fetch: FactoryFetch;
  readonly writeLine: (text: string) => void;
};

export function nextPageUrl(link: string | null): string | undefined {
  if (link === null) return undefined;
  for (const part of link.split(',')) {
    const url = /<([^>]+)>/.exec(part)?.[1];
    if (url !== undefined && /rel="next"/.test(part)) return url;
  }
  return undefined;
}

export function githubPageUrl(link: string | null): string | undefined {
  const url = nextPageUrl(link);
  if (url === undefined) return undefined;
  if (!url.startsWith(`${API}/`))
    throw new Error('GitHub page link left the API host');
  return url;
}

type FactoryTransport = {
  call(method: string, url: string, body?: unknown): Promise<FactoryResponse>;
  github(
    method: string,
    path: string,
    body?: unknown
  ): Promise<FactoryResponse>;
  collection(path: string): Promise<readonly unknown[]>;
};

function createTransport(token: string, fetch: FactoryFetch): FactoryTransport {
  const headers = {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    'user-agent': 'issue-factory',
    'x-github-api-version': '2022-11-28',
  };
  const call: FactoryTransport['call'] = (method, url, body) =>
    fetch(url, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const github: FactoryTransport['github'] = async (method, path, body) => {
    const response = await call(method, `${API}${path}`, body);
    if (response.status >= 200 && response.status < 300) return response;
    throw new Error(
      `GitHub ${method} ${path} failed (${String(response.status)}): ${apiMessage(response.text)}`
    );
  };
  const collection: FactoryTransport['collection'] = async (path) => {
    const items: unknown[] = [];
    let next: string | undefined = `${API}${path}`;
    for (let page = 0; page < PAGE_CAP && next !== undefined; page += 1) {
      const response = await github('GET', next.slice(API.length));
      const parsed: unknown = JSON.parse(response.text);
      if (!Array.isArray(parsed))
        throw new TypeError('GitHub collection is not an array');
      items.push(...parsed);
      next = githubPageUrl(response.link);
    }
    if (next !== undefined) throw new Error('GitHub page cap exceeded');
    return items;
  };
  return { call, github, collection };
}

async function fetchIssue(
  call: FactoryTransport['call'],
  repo: string,
  number: number
): Promise<IssueView | undefined> {
  const path = `/repos/${repo}/issues/${String(number)}`;
  const response = await call('GET', `${API}${path}`);
  if (response.status === 404) return undefined;
  if (response.status < 200 || response.status >= 300)
    throw new Error(
      `GitHub GET ${path} failed (${String(response.status)}): ${apiMessage(response.text)}`
    );
  return readListedIssue(JSON.parse(response.text));
}

async function updatePullBranch(
  call: FactoryTransport['call'],
  repo: string,
  number: number
): Promise<'updated' | 'current' | 'conflict'> {
  const path = `/repos/${repo}/pulls/${String(number)}/update-branch`;
  const response = await call('PUT', `${API}${path}`);
  const update = interpretBranchUpdate(
    response.status,
    apiMessage(response.text)
  );
  if (update === undefined)
    throw new Error(
      `GitHub PUT ${path} failed (${String(response.status)}): ${apiMessage(response.text)}`
    );
  return update;
}

async function enablePullAutoMerge(
  call: FactoryTransport['call'],
  nodeId: string
): Promise<void> {
  const response = await call('POST', `${API}/graphql`, {
    query:
      'mutation($id:ID!){enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:SQUASH}){pullRequest{number}}}',
    variables: { id: nodeId },
  });
  if (response.status < 200 || response.status >= 300)
    throw new Error(`GitHub auto-merge failed (${String(response.status)})`);
  const message = graphMessage(response.text);
  if (message !== undefined && !autoMergeFailureIsDone(message))
    throw new Error(`GitHub auto-merge failed: ${message}`);
}

async function dispatchWebhook(input: {
  readonly webhook: string;
  readonly repo: string;
  readonly fetch: FactoryFetch;
  readonly writeLine: (text: string) => void;
  readonly command: DispatchCommand;
}): Promise<void> {
  if (input.webhook.length === 0)
    throw new Error('Issue factory webhook is unset');
  input.writeLine(
    `dispatch issue ${String(input.command.issue)} (${input.command.reason})`
  );
  let response: FactoryResponse;
  try {
    response = await input.fetch(input.webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'solve-issue',
        repository: input.repo,
        issue: input.command.issue,
        delivery: input.command.delivery,
        reason: input.command.reason,
        coalesce: input.command.coalesce,
      }),
    });
  } catch {
    throw new Error('Issue factory webhook request failed');
  }
  if (response.status < 200 || response.status >= 300)
    throw new Error(
      `Issue factory webhook failed (${String(response.status)})`
    );
}

export function createFactoryGitHub(input: {
  readonly repository: string;
  readonly token: string;
  readonly webhook: string;
  readonly fetch: FactoryFetch;
  readonly writeLine: (text: string) => void;
}): FactoryGitHub {
  if (!REPOSITORY.test(input.repository))
    throw new TypeError('GITHUB_REPOSITORY does not have the expected shape');
  const { call, github, collection } = createTransport(
    input.token,
    input.fetch
  );
  const repo = input.repository;
  return {
    listOpenIssues: async () =>
      (
        await collection(`/repos/${repo}/issues?state=open&per_page=100`)
      ).flatMap((item) => {
        const issue = readListedIssue(item);
        return issue === undefined ? [] : [issue];
      }),
    listOpenPulls: async () =>
      (await collection(`/repos/${repo}/pulls?state=open&per_page=100`)).map(
        (item) => readPull(item, 'pull request')
      ),
    getPull: async (number) =>
      readPull(
        JSON.parse(
          (await github('GET', `/repos/${repo}/pulls/${String(number)}`)).text
        ),
        'pull request'
      ),
    getIssue: (number) => fetchIssue(call, repo, number),
    setBody: async (number, body) => {
      await github('PATCH', `/repos/${repo}/pulls/${String(number)}`, { body });
    },
    updateBranch: (number) => updatePullBranch(call, repo, number),
    enableAutoMerge: (nodeId) => enablePullAutoMerge(call, nodeId),
    dispatch: (command) =>
      dispatchWebhook({
        webhook: input.webhook,
        repo,
        fetch: input.fetch,
        writeLine: input.writeLine,
        command,
      }),
  };
}

export async function main(io: FactoryIo): Promise<void> {
  const repository = required(io.env['GITHUB_REPOSITORY'], 'GITHUB_REPOSITORY');
  const token = io.env['GH_TOKEN'] ?? io.env['GITHUB_TOKEN'] ?? '';
  if (token.length === 0) throw new Error('GH_TOKEN is unset');
  const pass = readPass(io.env['FACTORY_PASS']);
  const runId = required(io.env['GITHUB_RUN_ID'], 'GITHUB_RUN_ID');
  const eventPath = required(io.env['GITHUB_EVENT_PATH'], 'GITHUB_EVENT_PATH');
  const name = required(io.env['GITHUB_EVENT_NAME'], 'GITHUB_EVENT_NAME');
  const payload: unknown = JSON.parse(io.readText(eventPath));
  const event = readFactoryEvent(name, payload, repository);
  const github = createFactoryGitHub({
    repository,
    token,
    webhook: io.env['ISSUE_FACTORY_WEBHOOK'] ?? '',
    fetch: io.fetch,
    writeLine: io.writeLine,
  });
  await runIssueFactory(event, github, pass, runId);
}

function readPass(value: string | undefined): FactoryPass {
  if (value === 'solve' || value === 'merge') return value;
  throw new Error('FACTORY_PASS does not have the expected shape');
}

function required(value: string | undefined, name: string): string {
  if (value !== undefined && value.length > 0) return value;
  throw new Error(`${name} is unset`);
}

function apiMessage(text: string): string {
  if (text.trim().length === 0) return '';
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'message' in parsed &&
      typeof parsed.message === 'string'
    )
      return parsed.message;
  } catch {
    return '';
  }
  return '';
}

function firstGraphErrorMessage(
  errors: readonly unknown[]
): string | undefined {
  const first: unknown = errors[0];
  if (typeof first !== 'object' || first === null || !('message' in first))
    return undefined;
  return typeof first.message === 'string' ? first.message : undefined;
}

function graphMessage(text: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || !('errors' in parsed))
      return undefined;
    const { errors } = parsed;
    if (!Array.isArray(errors) || errors.length === 0) return undefined;
    const message = firstGraphErrorMessage(errors);
    if (message !== undefined) return message;
  } catch {
    return 'auto-merge response was not JSON';
  }
  return 'auto-merge response was not JSON';
}

if (import.meta.main)
  main({
    env: process.env,
    readText: readPayloadText,
    fetch: async (url, init) => {
      const response = await fetch(url, init);
      return {
        status: response.status,
        text: await response.text(),
        link: response.headers.get('link'),
      };
    },
    writeLine: (text) => {
      process.stdout.write(`${text}\n`);
    },
  }).catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : 'issue factory failed';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
