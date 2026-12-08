// @io-wall-ok process
import { spawnSync } from 'node:child_process';
import {
  failureLabels,
  INCIDENT_LABEL,
  incidentLabels,
  SLO_FAILURE_LABEL,
} from '../src/slo-issue-labels';
import { sloIssueId } from '../src/slo-issue-marker';
import type { SloIssue } from '../src/slo-issue-plan';

const LIST_LIMIT = '200';

const LABEL_SPECS: readonly (readonly [string, string, string])[] = [
  [
    SLO_FAILURE_LABEL,
    'B60205',
    'An objective is failing in production; the factory repairs it',
  ],
  [
    INCIDENT_LABEL,
    'D93F0B',
    'A page-severity alert is firing; the factory repairs it first',
  ],
];

function gh(args: readonly string[], input?: string): string {
  const run = spawnSync('gh', args, { encoding: 'utf8', input });
  if (run.status !== 0)
    throw new Error(
      `gh ${args[0] ?? ''} ${args[1] ?? ''} failed: ${run.stderr}`
    );
  return run.stdout.trim();
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

export function listSloIssues(
  repository: string,
  state: 'open' | 'closed'
): SloIssue[] {
  const parsed: unknown = JSON.parse(
    gh([
      'issue',
      'list',
      '--repo',
      repository,
      '--state',
      state,
      '--label',
      SLO_FAILURE_LABEL,
      '--limit',
      LIST_LIMIT,
      '--json',
      'number,body,closedAt',
    ]) || '[]'
  );
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry: unknown) => {
    if (!isRecord(entry)) return [];
    const { number, body, closedAt } = entry;
    if (typeof number !== 'number' || typeof body !== 'string') return [];
    return [
      {
        number,
        body,
        closedAtMs: typeof closedAt === 'string' ? Date.parse(closedAt) : null,
      },
    ];
  });
}

export function ensureSloLabels(repository: string): void {
  for (const [name, color, description] of LABEL_SPECS)
    gh([
      'label',
      'create',
      name,
      '--repo',
      repository,
      '--color',
      color,
      '--description',
      description,
      '--force',
    ]);
}

export function openSloIssue(input: {
  readonly repository: string;
  readonly owner: string;
  readonly title: string;
  readonly body: string;
  readonly page: boolean;
}): void {
  gh(
    [
      'issue',
      'create',
      '--repo',
      input.repository,
      '--title',
      input.title,
      ...(input.page ? incidentLabels() : failureLabels()).flatMap((label) => [
        '--label',
        label,
      ]),
      ...(input.owner === '' ? [] : ['--assignee', input.owner]),
      '--body-file',
      '-',
    ],
    input.body
  );
}

export function editSloIssue(input: {
  readonly repository: string;
  readonly issue: SloIssue;
  readonly page: boolean;
  readonly body: string | null;
}): void {
  const changes = [
    ...(input.page ? ['--add-label', INCIDENT_LABEL] : []),
    ...(input.body === null ? [] : ['--body-file', '-']),
  ];
  if (changes.length === 0) return;
  gh(
    [
      'issue',
      'edit',
      String(input.issue.number),
      '--repo',
      input.repository,
      ...changes,
    ],
    input.body ?? undefined
  );
}

export function closeSloIssue(input: {
  readonly repository: string;
  readonly issue: SloIssue;
  readonly comment: string;
}): void {
  gh([
    'issue',
    'close',
    String(input.issue.number),
    '--repo',
    input.repository,
    '--reason',
    'completed',
    '--comment',
    input.comment,
  ]);
}

export function describeSloIssue(issue: SloIssue): string {
  return sloIssueId(issue.body) ?? 'this objective';
}
