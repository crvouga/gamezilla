// @io-wall-ok locale
import {
  budgetInvariantViolations,
  type CiBudgets,
  looseningViolations,
} from './ci-budgets';
import { capacityViolations } from './deployment-capacity';
import {
  type WorkflowSources,
  workflowBudgetViolations,
} from './workflow-budget-policy';

export const AUTHORIZATION_LABEL = 'ci-budget-decision';

export const BUDGET_FILE = 'libs/tools-harness-ts/ci-budgets.json';

export const PROTECTED_PATHS: readonly string[] = [
  BUDGET_FILE,
  'libs/tools-harness-ts/scripts/ci-budgets.ts',
  'libs/tools-harness-ts/scripts/ci-budgets.test.ts',
  'libs/tools-harness-ts/scripts/ci-budgets-fixture.ts',
  'libs/tools-harness-ts/scripts/workflow-budget-policy.ts',
  'libs/tools-harness-ts/scripts/workflow-budget-policy.test.ts',
  'libs/tools-harness-ts/scripts/deployment-capacity.ts',
  'libs/tools-harness-ts/scripts/deployment-capacity.test.ts',
  'libs/tools-harness-ts/scripts/ci-watchdog.ts',
  'libs/tools-harness-ts/scripts/ci-watchdog-cli.ts',
  'libs/tools-harness-ts/scripts/ci-watchdog.test.ts',
  'libs/tools-harness-ts/scripts/ci-budget-guard.ts',
  'libs/tools-harness-ts/scripts/ci-budget-guard-cli.ts',
  'libs/tools-harness-ts/scripts/ci-budget-guard.test.ts',
  'libs/tools-harness-ts/scripts/workflow-pinning.test.ts',
  'libs/infra-server-ts/tests/release-shape.test.ts',
  'libs/infra-server-ts/tests/promotion.test.ts',
  '.github/workflows/ci-watchdog.yml',
  '.github/workflows/ci-budget-guard.yml',
  'libs/infra-shared-ts/tofu/modules/repository/required-checks/',
  'libs/infra-shared-ts/policy/git-hygiene.rego',
];

export type LabelEvent = {
  readonly event: string;
  readonly actor: string;
  readonly at: string;
};

export type GuardInput = {
  readonly base: CiBudgets;
  readonly head: CiBudgets;
  readonly changedFiles: readonly string[];
  readonly headWorkflows: WorkflowSources;
  readonly authorized: boolean;
};

export function isProtected(path: string): boolean {
  return PROTECTED_PATHS.some((entry) =>
    entry.endsWith('/') ? path.startsWith(entry) : path === entry
  );
}

export type HeadCommit = {
  readonly committedAt: string;
  readonly verified: boolean;
  readonly reason: string;
  readonly committer: string | undefined;
  readonly author: string | undefined;
};

export const PLATFORM_COMMITTER = 'web-flow';

export function signedByAdmin(
  head: HeadCommit,
  adminActors: ReadonlySet<string>
): boolean {
  return (
    head.verified &&
    head.reason === 'valid' &&
    head.committer !== undefined &&
    head.committer !== PLATFORM_COMMITTER &&
    head.author !== undefined &&
    adminActors.has(head.author) &&
    adminActors.has(head.committer)
  );
}

export function authorizedByAdmin(options: {
  readonly events: readonly LabelEvent[];
  readonly adminActors: ReadonlySet<string>;
  readonly head: HeadCommit;
}): boolean {
  const latest = [...options.events]
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);
  return (
    latest !== undefined &&
    latest.event === 'labeled' &&
    options.adminActors.has(latest.actor) &&
    signedByAdmin(options.head, options.adminActors) &&
    Date.parse(latest.at) >= Date.parse(options.head.committedAt)
  );
}

function unauthorizedChanges(input: GuardInput): string[] {
  const protectedChanges = input.changedFiles
    .filter(isProtected)
    .filter((path) => path !== BUDGET_FILE)
    .map(
      (path) =>
        `${path} is budget enforcement; changing it needs the ${AUTHORIZATION_LABEL} label from a repository administrator and a head commit that administrator signed`
    );
  const loosened = looseningViolations(input.base, input.head).map(
    (change) =>
      `${change}; a budget may only tighten without the ${AUTHORIZATION_LABEL} label from a repository administrator and a head commit that administrator signed`
  );
  return [...protectedChanges, ...loosened];
}

export function guardViolations(input: GuardInput): string[] {
  const decided = input.authorized
    ? []
    : [
        ...unauthorizedChanges(input),
        ...budgetInvariantViolations(input.head),
        ...capacityViolations(input.head),
      ];
  return [
    ...decided,
    ...workflowBudgetViolations(input.head, input.headWorkflows),
  ];
}
