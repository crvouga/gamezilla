import { BUG_REPORT_ID } from '@pkgs/feedback-shared-ts/bug-report';
import type {
  BugReport,
  BugReportRecords,
  CreatedIssue,
  DailyBugReports,
  ReceivedBugReport,
} from '@pkgs/feedback-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { type BugReportIssueOptions, bugReportIssue } from './issue-body';
import { isRecord } from './json-records';

export const BUG_REPORT_LABELS: readonly string[] = ['bug', 'bug-report'];

const GITHUB_API_ORIGIN = 'https://api.github.com';
const MAX_ISSUE_BODY = 65_536;
const PAGE = 100;
const MAX_PAGES = 6;
const MARKER =
  /^<!-- bug-report id=([0-9a-fA-F-]{36}) reporter=([0-9a-fA-F-]{36}) -->/;

export type GitHubBugReportRecordsOptions = {
  readonly http: HttpClient;
  readonly token: string;
  readonly repository: string;
  readonly environment: string;
  readonly apiOrigin?: string;
  readonly reportBaseUrl?: string;
  readonly notes?: BugReportIssueOptions['notes'];
};

type Issue = {
  readonly number?: unknown;
  readonly html_url?: unknown;
  readonly body?: unknown;
  readonly created_at?: unknown;
};

function markerOf(issue: Issue) {
  const marker =
    typeof issue.body === 'string' ? MARKER.exec(issue.body) : null;
  return marker?.[1] && marker[2]
    ? { id: marker[1], reporterId: marker[2] }
    : null;
}

function issueOf(value: unknown): Issue {
  if (!isRecord(value))
    throw new Error('GitHub answered with an unexpected issue');
  return value;
}

function issueList(value: unknown): readonly Issue[] {
  if (!Array.isArray(value))
    throw new Error('GitHub answered with an unexpected list');
  return value.map(issueOf);
}

function searchItems(value: unknown): readonly Issue[] {
  if (!isRecord(value) || value['items'] === undefined) return [];
  return issueList(value['items']);
}

function received(issue: Issue, id: string): ReceivedBugReport | null {
  const marker = markerOf(issue);
  if (
    marker?.id !== id ||
    typeof issue.number !== 'number' ||
    typeof issue.html_url !== 'string'
  )
    return null;
  return {
    reporterId: marker.reporterId,
    issue: { id: String(issue.number), url: issue.html_url },
  };
}

export class GitHubBugReportRecords implements BugReportRecords {
  private readonly labels: readonly string[];

  constructor(private readonly options: GitHubBugReportRecordsOptions) {
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(options.repository))
      throw new Error('Invalid issue repository');
    if (!/^[a-z0-9-]+$/.test(options.environment))
      throw new Error('Invalid bug report environment');
    this.labels = [...BUG_REPORT_LABELS, `env:${options.environment}`];
  }

  private url(path: string): string {
    return `${this.options.apiOrigin ?? GITHUB_API_ORIGIN}${path}`;
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.options.token}`,
      'X-GitHub-Api-Version': '2026-03-10',
      'User-Agent': 'bug-reports',
      'Content-Type': 'application/json',
    };
  }

  private async read(path: string): Promise<unknown> {
    const response = await this.options.http.fetch(this.url(path), {
      headers: this.headers(),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`GitHub refused to answer: ${response.status}`);
    }
    const body: unknown = await response.json();
    return body;
  }

  private async newest(page: number): Promise<readonly Issue[]> {
    const labels = encodeURIComponent(this.labels.slice(1).join(','));
    return issueList(
      await this.read(
        `/repos/${this.options.repository}/issues?labels=${labels}&state=all&sort=created&direction=desc&per_page=${PAGE}&page=${page}`
      )
    );
  }

  async find(id: string): Promise<ReceivedBugReport | null> {
    if (!BUG_REPORT_ID.test(id)) return null;
    const newest = await this.newest(1);
    const found = newest.map((issue) => received(issue, id)).find(Boolean);
    if (found) return found;
    const query = [
      `repo:${this.options.repository}`,
      'is:issue',
      ...this.labels.slice(1).map((label) => `label:"${label}"`),
      `"${id}" in:body`,
    ].join(' ');
    const items = searchItems(
      await this.read(
        `/search/issues?q=${encodeURIComponent(query)}&per_page=10`
      )
    );
    return items.map((issue) => received(issue, id)).find(Boolean) ?? null;
  }

  async countOnDay(day: string, reporterId: string): Promise<DailyBugReports> {
    let fromDevice = 0;
    let total = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const issues = await this.newest(page);
      for (const issue of issues) {
        const created =
          typeof issue.created_at === 'string'
            ? issue.created_at.slice(0, 10)
            : '';
        if (created < day) return { fromDevice, total };
        if (created !== day) continue;
        total++;
        if (markerOf(issue)?.reporterId === reporterId) fromDevice++;
      }
      if (issues.length < PAGE) break;
    }
    return { fromDevice, total };
  }

  async check(): Promise<void> {
    const response = await this.options.http.fetch(
      this.url(`/repos/${this.options.repository}/issues`),
      { method: 'POST', headers: this.headers(), body: '{}' }
    );
    await response.body?.cancel();
    if (response.status !== 422)
      throw new Error(`GitHub would not take an issue: ${response.status}`);
  }

  async record(report: BugReport): Promise<CreatedIssue> {
    const issue = bugReportIssue(report, {
      repository: this.options.repository,
      ...(this.options.reportBaseUrl
        ? { reportUrl: `${this.options.reportBaseUrl}/${report.id}` }
        : {}),
      ...(this.options.notes ? { notes: this.options.notes } : {}),
    });
    const marker = `<!-- bug-report id=${report.id} reporter=${report.reporterId} -->`;
    const response = await this.options.http.fetch(
      this.url(`/repos/${this.options.repository}/issues`),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          title: issue.title,
          body: `${marker}\n\n${issue.body}`.slice(0, MAX_ISSUE_BODY),
          labels: this.labels,
        }),
      }
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`GitHub refused the issue: ${response.status}`);
    }
    const created: unknown = await response.json();
    if (!isRecord(created)) throw new Error('Invalid issue response');
    const number = created['number'];
    const url = created['html_url'];
    if (typeof number !== 'number' || typeof url !== 'string')
      throw new Error('Invalid issue response');
    return { id: String(number), url };
  }
}
