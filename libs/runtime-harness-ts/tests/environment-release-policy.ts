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
    preparation.includes('if ! workspace_system; then') &&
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
type Job = { readonly name?: string; readonly if?: string };
type Workflow = {
  readonly on: Record<string, { readonly branches?: readonly string[] }>;
  readonly jobs: Record<string, Job>;
  readonly concurrency?: Concurrency;
};
type RequiredCheck = { readonly context: string };

const MAIN_ONLY = "github.ref == 'refs/heads/main'";

async function workflow(file: string): Promise<Workflow> {
  return Bun.YAML.parse(
    await Bun.file(`${ROOT}/.github/workflows/${file}`).text()
  ) as Workflow;
}

async function requiredChecks(): Promise<readonly string[]> {
  const dir = `${ROOT}/libs/infra-shared-ts/tofu/modules/repository/required-checks`;
  const files = [...new Bun.Glob('*.json').scanSync(dir)];
  const checks = await Promise.all(
    files.map(
      async (file) =>
        (await Bun.file(`${dir}/${file}`).json()) as RequiredCheck
    )
  );
  return checks.map((check) => check.context);
}

function onlyMain(events: Workflow['on'], event: string): boolean {
  const branches = events[event]?.branches;
  return branches?.length === 1 && branches[0] === 'main';
}

// Verify PR is the release check: main accepts a change only once its
// required check passed, and Release ships nothing but main.
export async function readReleasePolicy(): Promise<ReleasePolicy> {
  const [release, check, required] = await Promise.all([
    workflow('deploy.yml'),
    workflow('verify-pr.yml'),
    requiredChecks(),
  ]);
  const checkNames = Object.values(check.jobs).map((job) => job.name);
  const checkGatesMain =
    onlyMain(check.on, 'pull_request') &&
    required.length > 0 &&
    required.every((context) => checkNames.includes(context));
  const releasesOnlyMain =
    onlyMain(release.on, 'push') &&
    Object.values(release.jobs).every((job) => job.if?.includes(MAIN_ONLY));
  const checkGroup =
    typeof check.concurrency === 'object' ? check.concurrency.group : undefined;
  const activeReleaseIsProtected =
    typeof release.concurrency === 'object' &&
    release.concurrency['cancel-in-progress'] === false;
  return {
    shipNeedsPassingCheck: checkGatesMain && releasesOnlyMain,
    newerProposalReplacesCheck:
      typeof check.concurrency === 'object' &&
      check.concurrency['cancel-in-progress'] === true &&
      (checkGroup?.includes('github.event.pull_request.number') ?? false),
    releaseCheckIsNotReplaced:
      activeReleaseIsProtected &&
      (checkGroup?.includes('github.event.pull_request.number') ?? false),
    underwayIsNotCancelled: activeReleaseIsProtected,
    noUndoOfStartedRelease:
      activeReleaseIsProtected &&
      !Object.keys(release.jobs).some((name) => name.includes('rollback')),
  };
}
