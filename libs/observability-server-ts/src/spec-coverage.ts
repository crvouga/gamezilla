import type { SyntheticCheck } from './synthetic-checks';
import { SYNTHETIC_CHECKS } from './synthetic-checks';

export type ContextCoverage =
  | { readonly kind: 'watched'; readonly checks: readonly SyntheticCheck[] }
  | { readonly kind: 'exempt'; readonly why: string }
  | { readonly kind: 'unwatched'; readonly why: string };

const watched = (...checks: SyntheticCheck[]): ContextCoverage => ({
  kind: 'watched',
  checks,
});

const GAME_JOURNEYS: readonly SyntheticCheck[] = [
  'journeys.back-from-quoridor',
  'journeys.battleship-game',
  'journeys.chess-puzzle-history',
  'journeys.connect-four-game',
  'journeys.critical-journeys',
  'journeys.game-session',
  'journeys.hearts-first-trick',
  'journeys.hearts-start',
  'journeys.light-cycles-start',
  'journeys.multiplayer-game',
  'journeys.numberlink-packs',
  'journeys.pong-game',
  'journeys.quoridor-game',
  'journeys.recover-game-session',
  'journeys.return-to-quoridor',
  'journeys.sokoban-packs',
  'journeys.word-tiles-start',
];

export const SPEC_COVERAGE: Readonly<Record<string, ContextCoverage>> = {
  auth: watched('auth.sign-in', 'journeys.critical-journeys'),
  billing: watched('billing.payments', 'journeys.critical-journeys'),
  chess: watched(
    'journeys.chess-puzzle-history',
    'journeys.critical-journeys',
    'journeys.multiplayer-game',
    'journeys.game-session'
  ),
  'chess-board': watched(
    'journeys.chess-puzzle-history',
    'journeys.critical-journeys',
    'journeys.multiplayer-game',
    'journeys.game-session'
  ),
  'db-indexes': {
    kind: 'exempt',
    why: 'Index reconciliation runs inside Release, never on behalf of a person; a failed run fails Release, which alerts as an important CI workflow failing on main.',
  },
  'developer-tools': {
    kind: 'exempt',
    why: "The team's own test-world and release tools; they run in development and CI, never in production, and a failure fails the CI workflow that uses them.",
  },
  feedback: watched('feedback.receiving-bug-reports'),
  friends: {
    kind: 'unwatched',
    why: 'Only people search is checked live (critical journeys); sending, accepting and blocking friends are not.',
  },
  games: watched(...GAME_JOURNEYS),
  journeys: watched(...GAME_JOURNEYS, 'journeys.join-and-offline'),
  matchmaking: watched('journeys.multiplayer-game'),
  observatory: {
    kind: 'unwatched',
    why: 'No live check opens the User Observatory in production.',
  },
  profile: {
    kind: 'unwatched',
    why: 'Signing in, changing an avatar and finding a person are checked live; deleting an account and exporting personal data within their deadlines are not.',
  },
  puzzles: watched(
    'journeys.chess-puzzle-history',
    'journeys.critical-journeys',
    'journeys.numberlink-packs',
    'journeys.sokoban-packs'
  ),
  room: watched(
    'journeys.multiplayer-game',
    'journeys.battleship-game',
    'journeys.connect-four-game',
    'journeys.pong-game',
    'journeys.quoridor-game'
  ),
  runtime: watched(
    'runtime.reaching-the-app',
    'runtime.serving-people',
    'runtime.connected-services',
    'runtime.stored-files',
    'runtime.declared-environment',
    'runtime.request-records'
  ),
  spaces: watched(
    'spaces.spaces',
    'spaces.live-updates',
    'journeys.join-and-offline',
    'journeys.return-to-quoridor'
  ),
  'sync-engine': watched(
    'journeys.join-and-offline',
    'journeys.multiplayer-game'
  ),
  'synthetic-population': {
    kind: 'unwatched',
    why: 'No live check sees Synthetic Users online and looking for opponents in production.',
  },
};

export function derivedChecks(context: string): readonly SyntheticCheck[] {
  return SYNTHETIC_CHECKS.filter(
    (check) =>
      check.startsWith(`${context}.`) ||
      check.startsWith(`journeys.${context}-`)
  );
}

export function unwatchedContexts(): readonly string[] {
  return Object.entries(SPEC_COVERAGE)
    .filter(([, coverage]) => coverage.kind === 'unwatched')
    .map(([context]) => context)
    .sort();
}

type CoverageInput = {
  readonly contexts: readonly string[];
  readonly countedChecks: ReadonlySet<string>;
};

export function specCoverageIssues(input: CoverageInput): readonly string[] {
  return [
    ...input.contexts.flatMap((context) => contextIssues(context, input)),
    ...Object.entries(SPEC_COVERAGE).flatMap(([context, coverage]) =>
      coverageIssues(context, coverage, input)
    ),
  ];
}

function uncountedIssues(
  context: string,
  checks: readonly string[],
  countedChecks: ReadonlySet<string>
): readonly string[] {
  return checks
    .filter((check) => !countedChecks.has(check))
    .map(
      (check) =>
        `${context} is watched by ${check}, which no live objective's indicator counts`
    );
}

function contextIssues(
  context: string,
  input: CoverageInput
): readonly string[] {
  const derived = derivedChecks(context);
  const issues: string[] = [];
  if (SPEC_COVERAGE[context] === undefined && derived.length === 0) {
    issues.push(
      `specs/${context} has behavior but no live check is named after it and it has no entry in SPEC_COVERAGE (libs/observability-server-ts/src/spec-coverage.ts): name the live checks that exercise it in production`
    );
  }
  issues.push(...uncountedIssues(context, derived, input.countedChecks));
  return issues;
}

function coverageIssues(
  context: string,
  coverage: ContextCoverage,
  input: CoverageInput
): readonly string[] {
  const issues: string[] = [];
  if (!input.contexts.includes(context)) {
    issues.push(`SPEC_COVERAGE names ${context}, which specs/ does not have`);
  }
  if (coverage.kind === 'watched') {
    if (coverage.checks.length === 0)
      issues.push(`${context} is watched by no check`);
    issues.push(
      ...uncountedIssues(context, coverage.checks, input.countedChecks)
    );
    return issues;
  }
  if (coverage.why.trim() === '') {
    issues.push(`${context} is ${coverage.kind} without saying why`);
  }
  return issues;
}
