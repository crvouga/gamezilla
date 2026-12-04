import { createRuntime } from '@crvouga/mockingbird-service-github';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createBugReportHttpApp } from '@pkgs/feedback-server-ts/bug-report-http-app';
import { GitHubBugReportRecords } from '@pkgs/feedback-server-ts/github-bug-report-records';
import { objectStoreBugReportAttachments } from '@pkgs/feedback-server-ts/object-store-bug-reports';
import type {
  BugReport,
  BugReportRecords,
} from '@pkgs/feedback-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';

export const EXAMPLE_ORIGIN = 'http://local';

const GITHUB = 'http://github.mock';
const REPOSITORY = 'team/app';
const OUTAGE = 'example-team-not-receiving';
const PAGE = 100;
const MAX_PAGES = 1000;
const AS_THE_TEAM = { headers: { Authorization: 'Bearer example' } };

export type ReceivedBugReport = {
  readonly report: BugReport | null;
  readonly issue: string;
  readonly labels: readonly string[];
  readonly receivedAt: string;
};

type Issue = {
  readonly number: number;
  readonly body?: string | null;
  readonly labels?: readonly { name: string }[];
  readonly created_at: string;
};

function serviceClock(clock: Clock) {
  return {
    now: () => clock.now(),
    set: () => undefined,
    advance: () => undefined,
    freeze: () => undefined,
    unfreeze: () => undefined,
    reset: () => undefined,
    state: () => ({ now: clock.now(), frozen: false, offsetMs: 0 }),
  };
}

function isIssue(value: unknown): value is Issue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'number' in value &&
    typeof value.number === 'number' &&
    'created_at' in value &&
    typeof value.created_at === 'string'
  );
}

function makeRepository(listOfWork: HttpClient): Promise<Response> {
  const [owner, name] = REPOSITORY.split('/');
  return listOfWork.fetch(`${GITHUB}/__admin/github/repositories`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ owner, name }),
  });
}

async function listIssuesPage(
  listOfWork: HttpClient,
  page: number
): Promise<readonly Issue[]> {
  const response = await listOfWork.fetch(
    `${GITHUB}/repos/${REPOSITORY}/issues?state=all&per_page=${PAGE}&page=${page}`,
    AS_THE_TEAM
  );
  const listed: unknown = await response.json();
  if (!Array.isArray(listed) || !listed.every(isIssue))
    throw new Error(`GitHub did not list issues on page ${page}`);
  return listed;
}

async function listAllIssues(listOfWork: HttpClient): Promise<Issue[]> {
  const issues: Issue[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const listed = await listIssuesPage(listOfWork, page);
    issues.push(...listed);
    if (listed.length < PAGE) return issues.sort((a, b) => a.number - b.number);
  }
  throw new Error(`GitHub listed more than ${MAX_PAGES} pages of issues`);
}

function createRecords(
  writer: GitHubBugReportRecords,
  repositoryMade: Promise<unknown>,
  reports: Map<string, BugReport>
): BugReportRecords {
  return {
    async find(id) {
      await repositoryMade;
      return writer.find(id);
    },
    async countOnDay(day, reporterId) {
      await repositoryMade;
      return writer.countOnDay(day, reporterId);
    },
    async record(report) {
      await repositoryMade;
      const created = await writer.record(report);
      reports.set(created.id, report);
      return created;
    },
    check: () => writer.check(),
  };
}

function createWriter(listOfWork: HttpClient): GitHubBugReportRecords {
  return new GitHubBugReportRecords({
    http: listOfWork,
    token: 'example',
    repository: REPOSITORY,
    environment: 'example',
    apiOrigin: GITHUB,
  });
}

function createServer(clock: Clock, records: BugReportRecords) {
  return createBugReportHttpApp({
    store: {
      records,
      attachments: objectStoreBugReportAttachments(
        new ObjectStoreImplInMemory()
      ),
    },
    clock,
    allowedOrigins: [EXAMPLE_ORIGIN],
  });
}

export function createExampleTeam(clock: Clock) {
  const reports = new Map<string, BugReport>();
  let lastSent: (() => Promise<Response>) | null = null;
  const gitHub = createRuntime({ clock: serviceClock(clock), seed: 1 });
  const listOfWork: HttpClient = {
    fetch: (input, init) => gitHub.fetch(new Request(input, init)),
  };
  const repositoryMade = makeRepository(listOfWork);
  const records = createRecords(
    createWriter(listOfWork),
    repositoryMade,
    reports
  );
  const server = createServer(clock, records);
  const http: HttpClient = {
    fetch(input, init) {
      const { signal: _signal, ...sent } = init ?? {};
      lastSent = () => server(new Request(input, sent));
      return server(new Request(input, init));
    },
  };
  return {
    http,
    async received(): Promise<readonly ReceivedBugReport[]> {
      await repositoryMade;
      return (await listAllIssues(listOfWork)).map((issue) => ({
        report: reports.get(String(issue.number)) ?? null,
        issue: issue.body ?? '',
        labels: (issue.labels ?? []).map((label) => label.name),
        receivedAt: issue.created_at,
      }));
    },
    async receiveAgain(): Promise<void> {
      await lastSent?.();
    },
    setReceiving(next: boolean): void {
      if (next) gitHub.faults.remove(OUTAGE);
      else
        gitHub.faults.add({
          id: OUTAGE,
          method: 'POST',
          status: 503,
          body: 'Unavailable',
        });
    },
  };
}
