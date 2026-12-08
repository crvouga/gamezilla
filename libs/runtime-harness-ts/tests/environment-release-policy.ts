import type {
  PreparationPolicy,
  ReleasePolicy,
} from '@libs/runtime-server-ts/environment-release';

const ROOT = `${import.meta.dir}/../../..`;

export async function readPreparationPolicy(): Promise<PreparationPolicy> {
  const workspace = `${ROOT}/libs/tools-harness-ts/workspace`;
  const preparation = await Bun.file(`${workspace}/setup.sh`).text();
  const opening = await Bun.file(`${workspace}/prepare.sh`).text();
  const reportsFailure =
    /if ! workspace_system(?: "[^"\n]+")?; then/.test(preparation) &&
    preparation.includes('!!! mise install failed');
  const openingHandlesFailure =
    opening.includes('if ! "') &&
    opening.includes('/setup.sh"; then') &&
    !/\bexit\s+[1-9]/.test(opening);
  const toldAt = opening.indexOf('!!! environment preparation is incomplete');
  const openAt = opening.indexOf('==> workspace may be opened');
  return {
    preparationFailureIsTold: reportsFailure && toldAt >= 0,
    preparationFailureStillOpens:
      openingHandlesFailure && toldAt >= 0 && openAt > toldAt,
  };
}

type Concurrency =
  | string
  | {
      readonly group?: string | undefined;
      readonly 'cancel-in-progress'?: boolean | string | undefined;
    };
type Job = {
  readonly name?: string | undefined;
  readonly if?: string | undefined;
  readonly concurrency?: Concurrency | undefined;
};
type Workflow = {
  readonly on: Record<string, unknown>;
  readonly jobs: Record<string, Job>;
  readonly concurrency?: Concurrency | undefined;
};

const MAIN = 'refs/heads/main';
const RECOVERY_JOB = 'release-recover';

function isReleaseJob(id: string): boolean {
  return id.startsWith('release-');
}
const REPOSITORY = `${ROOT}/libs/infra-shared-ts/tofu/modules/repository`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown, where: string): string | undefined {
  if (value === undefined || typeof value === 'string') return value;
  throw new Error(`${where} is not text`);
}

function concurrencyOf(value: unknown, where: string): Concurrency | undefined {
  if (value === undefined || typeof value === 'string') return value;
  if (!isRecord(value)) throw new Error(`${where} has no readable concurrency`);
  const cancel = value['cancel-in-progress'];
  return {
    group: textOf(value['group'], where),
    'cancel-in-progress':
      typeof cancel === 'boolean' || typeof cancel === 'string'
        ? cancel
        : undefined,
  };
}

function jobOf(value: unknown, where: string): Job {
  if (!isRecord(value)) throw new Error(`${where} is not a job`);
  return {
    name: textOf(value['name'], where),
    if: textOf(value['if'], where),
    concurrency: concurrencyOf(value['concurrency'], where),
  };
}

function workflowOf(value: unknown, file: string): Workflow {
  if (!isRecord(value)) throw new Error(`${file} is not a workflow`);
  const events = value['on'];
  const jobs = value['jobs'];
  if (!isRecord(events) || !isRecord(jobs))
    throw new Error(`${file} has no events or jobs`);
  return {
    on: events,
    jobs: Object.fromEntries(
      Object.entries(jobs).map(([id, job]) => [
        id,
        jobOf(job, `${file} job ${id}`),
      ])
    ),
    concurrency: concurrencyOf(value['concurrency'], file),
  };
}

function keepsActiveRun(owner: {
  readonly concurrency?: Concurrency | undefined;
}): boolean {
  const setting = owner.concurrency;
  return (
    typeof setting !== 'object' ||
    (setting['cancel-in-progress'] ?? false) === false
  );
}

function group(owner: {
  readonly concurrency?: Concurrency | undefined;
}): string {
  const setting = owner.concurrency;
  return (typeof setting === 'object' ? setting.group : setting) ?? '';
}

async function workflow(file: string): Promise<Workflow> {
  const text = await Bun.file(`${ROOT}/.github/workflows/${file}`).text();
  return workflowOf(Bun.YAML.parse(text), file);
}

async function requiredChecks(): Promise<readonly string[]> {
  const dir = `${REPOSITORY}/required-checks`;
  const contexts: string[] = [];
  for await (const file of new Bun.Glob('*.json').scan(dir)) {
    const check: unknown = await Bun.file(`${dir}/${file}`).json();
    const context = isRecord(check) ? check['context'] : undefined;
    if (typeof context === 'string') contexts.push(context);
  }
  return contexts;
}

async function mainTakesOnlyCheckedChanges(): Promise<boolean> {
  const module = await Bun.file(`${REPOSITORY}/main.tf`).text();
  const start = module.indexOf('resource "github_repository_ruleset" "main"');
  if (start < 0) return false;
  const next = module.indexOf('\nresource ', start + 1);
  const ruleset = module.slice(start, next < 0 ? undefined : next);
  return (
    ruleset.includes(`include = ["${MAIN}"]`) &&
    /\bpull_request\s*\{/.test(ruleset) &&
    /\brequired_status_checks\s*\{/.test(ruleset) &&
    !/bypass_mode\s*=\s*"always"/.test(ruleset)
  );
}

function pushBranches(deploy: Workflow): readonly unknown[] | undefined {
  const push = deploy.on['push'];
  if (!isRecord(push)) return undefined;
  const branches: unknown = push['branches'];
  return Array.isArray(branches) ? branches : undefined;
}

function shipsOnlyMain(deploy: Workflow): boolean {
  const branches = pushBranches(deploy);
  return (
    Object.keys(deploy.on).every(
      (event) => event === 'push' || event === 'workflow_dispatch'
    ) &&
    branches?.length === 1 &&
    branches[0] === 'main' &&
    Object.values(deploy.jobs).every(
      (job) => job.if?.includes(`github.ref == '${MAIN}'`) ?? false
    )
  );
}

function checkIsPerChange(check: Workflow): boolean {
  return group(check).includes('github.event.pull_request.number');
}

function releaseCheckIsRequired(
  checks: readonly Workflow[],
  required: readonly string[]
): boolean {
  const checkNames = checks.flatMap((check) =>
    Object.values(check.jobs).map((job) => job.name)
  );
  return (
    required.length > 0 && required.every((name) => checkNames.includes(name))
  );
}

function activeReleaseIsProtected(deploy: Workflow): boolean {
  const releaseJobs = Object.entries(deploy.jobs).filter(([id]) =>
    isReleaseJob(id)
  );
  return (
    releaseJobs.length > 0 &&
    releaseJobs.every(
      ([, job]) =>
        typeof job.concurrency === 'object' &&
        job.concurrency['cancel-in-progress'] === false
    )
  );
}

function proposalReplacesCheck(check: Workflow): boolean {
  return (
    Object.hasOwn(check.on, 'pull_request') &&
    typeof check.concurrency === 'object' &&
    check.concurrency['cancel-in-progress'] === true &&
    checkIsPerChange(check)
  );
}

function releaseCheckIsReplaced(check: Workflow, deploy: Workflow): boolean {
  const release = deploy.jobs['release-build'];
  return (
    activeReleaseIsProtected(deploy) &&
    checkIsPerChange(check) &&
    release !== undefined &&
    group(check) !== group(release) &&
    Object.values(check.jobs).every(keepsActiveRun) &&
    Object.values(deploy.jobs).every(keepsActiveRun)
  );
}

function startedReleaseCanUndo(deploy: Workflow): boolean {
  return (
    activeReleaseIsProtected(deploy) &&
    Object.entries(deploy.jobs).every(([id, job]) =>
      isReleaseJob(id)
        ? id === RECOVERY_JOB ||
          !/\b(cancelled|failure|always)\(\)/.test(job.if ?? '')
        : (job.if?.includes('inputs.rollback') ?? false)
    )
  );
}

export async function readReleasePolicy(): Promise<ReleasePolicy> {
  const [deploy, check, scopeCheck, required, guarded] = await Promise.all([
    workflow('deploy.yml'),
    workflow('verify-pr.yml'),
    workflow('factory-scope.yml'),
    requiredChecks(),
    mainTakesOnlyCheckedChanges(),
  ]);
  return {
    shipNeedsPassingCheck:
      shipsOnlyMain(deploy) &&
      releaseCheckIsRequired([check, scopeCheck], required) &&
      Object.values(check.jobs).some((job) => job.name === 'verify:end') &&
      guarded,
    newerProposalReplacesCheck: proposalReplacesCheck(check),
    releaseCheckIsNotReplaced: releaseCheckIsReplaced(check, deploy),
    underwayIsNotCancelled: activeReleaseIsProtected(deploy),
    noUndoOfStartedRelease: startedReleaseCanUndo(deploy),
  };
}
