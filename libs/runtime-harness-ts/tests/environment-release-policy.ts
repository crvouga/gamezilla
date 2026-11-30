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
  // Opening a workspace is prepare.sh's contract. Run may repair dependencies
  // later without making a failed preparation close the editor environment.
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
      readonly group?: string;
      readonly 'cancel-in-progress'?: boolean | string;
    };
type Job = {
  readonly name?: string;
  readonly if?: string;
  readonly needs?: string | readonly string[];
  readonly concurrency?: Concurrency;
};
type Workflow = {
  readonly on: Record<string, unknown>;
  readonly jobs: Record<string, Job>;
  readonly concurrency?: Concurrency;
};

const MAIN = 'refs/heads/main';
const REPOSITORY = `${ROOT}/libs/infra-shared-ts/tofu/modules/repository`;

function keepsActiveRun(owner: {
  readonly concurrency?: Concurrency;
}): boolean {
  const setting = owner.concurrency;
  return (
    typeof setting !== 'object' ||
    (setting['cancel-in-progress'] ?? false) === false
  );
}

function group(owner: { readonly concurrency?: Concurrency }): string {
  const setting = owner.concurrency;
  return (typeof setting === 'object' ? setting.group : setting) ?? '';
}

/** The job runs only on a rollback dispatch, never on a pushed release. */
function onlyRollsBack(job: Job): boolean {
  return /(?<!!)\binputs\.rollback\b/.test(job.if ?? '');
}

/** A job that would run because a release was stopped or failed. */
function runsAfterStop(job: Job): boolean {
  return /\b(?:always|cancelled|failure)\(\)/.test(job.if ?? '');
}

/**
 * The concurrency each release job runs under: its own, or the workflow's
 * when it declares none.
 */
function releaseSlots(deploy: Workflow): readonly Job[] {
  return Object.values(deploy.jobs)
    .filter((job) => !onlyRollsBack(job))
    .map((job) => {
      const concurrency = job.concurrency ?? deploy.concurrency;
      return concurrency === undefined ? {} : { concurrency };
    });
}

async function workflow(file: string): Promise<Workflow> {
  return Bun.YAML.parse(
    await Bun.file(`${ROOT}/.github/workflows/${file}`).text()
  ) as Workflow;
}

/** The status checks the `main` ruleset requires before a change merges. */
async function requiredChecks(): Promise<readonly string[]> {
  const dir = `${REPOSITORY}/required-checks`;
  const contexts: string[] = [];
  for await (const file of new Bun.Glob('*.json').scan(dir)) {
    const check = (await Bun.file(`${dir}/${file}`).json()) as {
      readonly context?: string;
    };
    if (check.context !== undefined) contexts.push(check.context);
  }
  return contexts;
}

/** The `main` ruleset admits a change only through a pull request whose required checks passed. */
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

function shipsOnlyMain(deploy: Workflow): boolean {
  const push = deploy.on['push'] as
    | { readonly branches?: readonly string[] }
    | undefined;
  return (
    Object.keys(deploy.on).every(
      (event) => event === 'push' || event === 'workflow_dispatch'
    ) &&
    push?.branches?.length === 1 &&
    push.branches[0] === 'main' &&
    Object.values(deploy.jobs).every(
      (job) => job.if?.includes(`github.ref == '${MAIN}'`) ?? false
    )
  );
}

/**
 * Release ships main and nothing else. Verify PR is the release check: the
 * `main` ruleset lets a change onto main only once that check passed, and a
 * failed check leaves the change off main, so Release never sees it.
 */
export async function readReleasePolicy(): Promise<ReleasePolicy> {
  const [deploy, check, required, guarded] = await Promise.all([
    workflow('deploy.yml'),
    workflow('verify-pr.yml'),
    requiredChecks(),
    mainTakesOnlyCheckedChanges(),
  ]);
  const checkNames = Object.values(check.jobs).map((job) => job.name);
  const releaseCheckIsRequired =
    required.length > 0 && required.every((name) => checkNames.includes(name));
  const checkIsPerChange = group(check).includes(
    'github.event.pull_request.number'
  );
  const slots = releaseSlots(deploy);
  const activeReleaseIsProtected =
    slots.length > 0 &&
    slots.every(
      (slot) =>
        typeof slot.concurrency === 'object' &&
        slot.concurrency['cancel-in-progress'] === false
    );
  return {
    shipNeedsPassingCheck:
      shipsOnlyMain(deploy) && releaseCheckIsRequired && guarded,
    newerProposalReplacesCheck:
      Object.hasOwn(check.on, 'pull_request') &&
      typeof check.concurrency === 'object' &&
      check.concurrency['cancel-in-progress'] === true &&
      checkIsPerChange,
    releaseCheckIsNotReplaced:
      activeReleaseIsProtected &&
      checkIsPerChange &&
      slots.every((slot) => group(slot) !== group(check)) &&
      Object.values(check.jobs).every(keepsActiveRun) &&
      Object.values(deploy.jobs).every(keepsActiveRun),
    underwayIsNotCancelled: activeReleaseIsProtected,
    noUndoOfStartedRelease:
      activeReleaseIsProtected &&
      !Object.values(deploy.jobs).some(runsAfterStop) &&
      Object.entries(deploy.jobs).every(
        ([name, job]) =>
          !name.includes('rollback') ||
          (onlyRollsBack(job) && job.needs === undefined)
      ),
  };
}
