import { playwrightRegressionProof } from './playwright-regression-proof';
import { quintRegressionProof } from './quint-regression-proof';

export type KnownBug = {
  readonly id: string;
  readonly summary: string;
  readonly regressionTest: string;
};

export type ProofFiles = {
  readonly owns: (path: string) => boolean;
  readonly read: (path: string) => string | null;
};

export function regressionMarker(bugId: string): string {
  return `regression: ${bugId}`;
}

export function regressionTag(bugId: string): string {
  return `@regression:${bugId}`;
}

const TEST_FILE = /\.test\.tsx?$/;
const PLAYWRIGHT_FILE = /\.checks\.ts$/;
const PROPERTY_FILE = /\.property\.(?:test\.tsx?|checks\.ts)$/;
const FEATURE_FILE = /\.feature$/;
const QUINT_BINDING = /(?:^|\/)tests\/quint\/[^/]+\.binding\.ts$/;

type RegressionKind = 'feature' | 'quint' | 'playwright' | 'test';

function regressionKind(path: string): RegressionKind | undefined {
  if (FEATURE_FILE.test(path)) return 'feature';
  if (QUINT_BINDING.test(path)) return 'quint';
  if (PLAYWRIGHT_FILE.test(path)) return 'playwright';
  if (TEST_FILE.test(path)) return 'test';
  return undefined;
}

type ProofInput = {
  readonly bugId: string;
  readonly body: string;
  readonly marker: string;
  readonly path: string;
  readonly files: ProofFiles;
};

function kindProof(kind: RegressionKind, input: ProofInput): string | null {
  if (kind === 'playwright')
    return playwrightRegressionProof(input.body, input.marker);
  if (kind === 'quint')
    return quintRegressionProof({
      body: input.body,
      bugId: input.bugId,
      path: input.path,
      files: input.files,
    });
  return null;
}

type ProofTarget = {
  readonly bug: KnownBug;
  readonly kind: RegressionKind;
  readonly path: string;
  readonly body: string;
  readonly files: ProofFiles;
};

function proofFailures(target: ProofTarget): string[] {
  const { bug, kind, path, body, files } = target;
  const marker =
    kind === 'feature' ? regressionTag(bug.id) : regressionMarker(bug.id);
  const failures: string[] = [];
  if (!body.includes(marker))
    failures.push(`does not contain marker "${marker}"`);
  const proof = kindProof(kind, { bugId: bug.id, body, marker, path, files });
  if (proof !== null) failures.push(proof);
  return failures;
}

function validateRegressionTest(
  bug: KnownBug,
  files: ProofFiles,
  errors: string[]
): void {
  const label = `known-bugs:${bug.id}`;
  const path = bug.regressionTest;
  const kind = typeof path === 'string' ? regressionKind(path) : undefined;
  if (kind === undefined) {
    errors.push(
      `${label}: regressionTest must be a *.test.ts(x) or *.feature file, a marked Playwright *.checks.ts test, or a pinned tests/quint/*.binding.ts registration`
    );
    return;
  }
  if (PROPERTY_FILE.test(path)) {
    errors.push(
      `${label}: ${path} is a property test — a regression guard is an example test that pins the input that broke`
    );
    return;
  }
  if (!files.owns(path)) return;
  const body = files.read(path);
  if (body === null) {
    errors.push(`${label}: regression test not found: ${path}`);
    return;
  }
  for (const failure of proofFailures({ bug, kind, path, body, files })) {
    errors.push(`${label}: ${path} ${failure}`);
  }
}

function validateKnownBugs(
  bugs: readonly KnownBug[],
  files: ProofFiles,
  errors: string[]
): void {
  for (const bug of bugs) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(bug.id)) {
      errors.push(
        `known-bugs: file name "${bug.id}.json" must be lower-kebab-case`
      );
    }
    if (bug.summary.trim().length === 0) {
      errors.push(`known-bugs: entry "${bug.id}" needs a summary`);
    }
    validateRegressionTest(bug, files, errors);
  }
}

export function validateGoalGate(input: {
  readonly knownBugs: readonly KnownBug[];
  readonly proofFiles: ProofFiles;
}): readonly string[] {
  const errors: string[] = [];
  validateKnownBugs(input.knownBugs, input.proofFiles, errors);
  return errors;
}

function validateProofFiles(input: {
  readonly knownBugs: readonly KnownBug[];
  readonly files: ProofFiles;
}): readonly string[] {
  const errors: string[] = [];
  for (const bug of input.knownBugs) {
    validateRegressionTest(bug, input.files, errors);
  }
  return errors;
}

const PACKAGE = /^(?:apps|libs|pkgs)\/[^/]+(?=\/)/;

export function validateRegister(input: {
  readonly knownBugs: readonly KnownBug[];
  readonly read: ProofFiles['read'];
}): readonly string[] {
  const { knownBugs, read } = input;
  const packages = [
    ...new Set(
      knownBugs.flatMap((bug) => PACKAGE.exec(bug.regressionTest)?.[0] ?? [])
    ),
  ].sort();
  return [
    ...validateGoalGate({
      knownBugs,
      proofFiles: { owns: (path) => !PACKAGE.test(path), read },
    }),
    ...packages.flatMap((pkg) =>
      validateProofFiles({
        knownBugs,
        files: { owns: (path) => path.startsWith(`${pkg}/`), read },
      })
    ),
  ];
}
