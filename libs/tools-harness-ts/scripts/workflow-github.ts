import { isJsonRecord } from './json-fields';
import { parseJsonAs } from './parse-json-as';

export type GitHubWorkflow = {
  readonly databaseId: number;
  readonly headSha: string;
  readonly status: string;
  readonly conclusion: string;
  readonly createdAt: string;
  readonly url: string;
  readonly event: string;
};
export type GitHubPorts = {
  readonly run: (command: readonly string[]) => string;
  readonly sleep: (milliseconds: number) => Promise<unknown>;
  readonly log: (message: string) => void;
  readonly onWorkflow: (workflow: GitHubWorkflow) => void;
};
export type GitHubTarget = {
  readonly repository: string;
  readonly workflow: string;
  readonly branch: string;
  readonly sha: string;
  readonly inputs: Readonly<Record<string, string>>;
};

export function selectWorkflow(
  workflows: readonly GitHubWorkflow[],
  sha: string
): GitHubWorkflow | undefined {
  return workflows
    .filter((candidate) => candidate.headSha === sha)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
}

function isGitHubWorkflow(value: unknown): value is GitHubWorkflow {
  return (
    isJsonRecord(value) &&
    typeof value['databaseId'] === 'number' &&
    typeof value['headSha'] === 'string' &&
    typeof value['status'] === 'string' &&
    typeof value['conclusion'] === 'string' &&
    typeof value['createdAt'] === 'string' &&
    typeof value['url'] === 'string' &&
    typeof value['event'] === 'string'
  );
}

function isGitHubWorkflowList(value: unknown): value is GitHubWorkflow[] {
  return Array.isArray(value) && value.every(isGitHubWorkflow);
}

export function listWorkflows(
  target: GitHubTarget,
  ports: GitHubPorts
): readonly GitHubWorkflow[] {
  return parseJsonAs(
    ports.run([
      'gh',
      'run',
      'list',
      '--repo',
      target.repository,
      '--workflow',
      target.workflow,
      '--branch',
      target.branch,
      '--limit',
      '200',
      '--json',
      'databaseId,headSha,status,conclusion,createdAt,url,event',
    ]),
    isGitHubWorkflowList
  );
}

export async function startWorkflow(
  target: GitHubTarget,
  ports: GitHubPorts
): Promise<GitHubWorkflow> {
  const existing = selectWorkflow(listWorkflows(target, ports), target.sha);
  ports.run([
    'gh',
    'workflow',
    'run',
    target.workflow,
    '--repo',
    target.repository,
    '--ref',
    target.branch,
    ...Object.entries(target.inputs).flatMap(([name, value]) => [
      '-f',
      `${name}=${value}`,
    ]),
  ]);
  for (let attempt = 0; attempt < 30; attempt++) {
    const found = selectWorkflow(listWorkflows(target, ports), target.sha);
    if (found !== undefined && found.databaseId !== existing?.databaseId) {
      ports.onWorkflow(found);
      return found;
    }
    await ports.sleep(2000);
  }
  throw new Error(
    `No ${target.workflow} run appeared for ${target.sha.slice(0, 9)}`
  );
}

type RunStatus = {
  readonly status: string;
  readonly conclusion: string;
  readonly jobs: readonly {
    readonly name: string;
    readonly status: string;
    readonly conclusion: string;
  }[];
};

function isRunStatus(value: unknown): value is RunStatus {
  return (
    isJsonRecord(value) &&
    typeof value['status'] === 'string' &&
    typeof value['conclusion'] === 'string' &&
    Array.isArray(value['jobs']) &&
    value['jobs'].every(
      (job) =>
        isJsonRecord(job) &&
        typeof job['name'] === 'string' &&
        typeof job['status'] === 'string' &&
        typeof job['conclusion'] === 'string'
    )
  );
}

function readRunStatus(
  workflow: GitHubWorkflow,
  target: GitHubTarget,
  ports: GitHubPorts
): RunStatus {
  return parseJsonAs(
    ports.run([
      'gh',
      'run',
      'view',
      String(workflow.databaseId),
      '--repo',
      target.repository,
      '--json',
      'status,conclusion,jobs',
    ]),
    isRunStatus
  );
}

function statusSummary(status: RunStatus): string {
  return `${status.status}: ${status.jobs.map((job) => `${job.name}=${job.conclusion || job.status}`).join(', ')}`;
}

function replacementRun(
  workflow: GitHubWorkflow,
  target: GitHubTarget,
  ports: GitHubPorts
): GitHubWorkflow | undefined {
  const next = selectWorkflow(
    listWorkflows(target, ports).filter(
      (candidate) => candidate.conclusion !== 'cancelled'
    ),
    target.sha
  );
  return next !== undefined &&
    Date.parse(next.createdAt) > Date.parse(workflow.createdAt)
    ? next
    : undefined;
}

function failedLogTail(
  workflow: GitHubWorkflow,
  target: GitHubTarget,
  ports: GitHubPorts
): string {
  return ports
    .run([
      'gh',
      'run',
      'view',
      String(workflow.databaseId),
      '--repo',
      target.repository,
      '--log-failed',
    ])
    .split('\n')
    .slice(-200)
    .join('\n');
}

export async function watchWorkflow(
  workflow: GitHubWorkflow,
  target: GitHubTarget,
  ports: GitHubPorts
): Promise<number> {
  let current = workflow;
  let previous = '';
  for (let attempt = 0; attempt < 1800; attempt++) {
    const status = readRunStatus(current, target, ports);
    const summary = statusSummary(status);
    if (summary !== previous) ports.log(summary);
    previous = summary;
    if (status.conclusion === 'cancelled') {
      const next = replacementRun(current, target, ports);
      if (next !== undefined) {
        current = next;
        ports.onWorkflow(next);
        continue;
      }
    }
    if (status.status === 'completed') {
      if (status.conclusion === 'failure')
        ports.log(failedLogTail(current, target, ports));
      return status.conclusion === 'success' ? 0 : 1;
    }
    await ports.sleep(2000);
  }
  throw new Error('GitHub workflow did not finish within one hour');
}
