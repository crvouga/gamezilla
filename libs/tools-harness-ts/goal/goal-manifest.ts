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

function validateRegressionTest(
  bug: KnownBug,
  files: ProofFiles,
  errors: string[]
): void {
  const label = `known-bugs:${bug.id}`;
  const path = bug.regressionTest;
  const feature = typeof path === 'string' && FEATURE_FILE.test(path);
  const quint = typeof path === 'string' && QUINT_BINDING.test(path);
  const playwright = typeof path === 'string' && PLAYWRIGHT_FILE.test(path);
  if (
    typeof path !== 'string' ||
    !(feature || quint || playwright || TEST_FILE.test(path))
  ) {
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
  const marker = feature ? regressionTag(bug.id) : regressionMarker(bug.id);
  if (!body.includes(marker)) {
    errors.push(`${label}: ${path} does not contain marker "${marker}"`);
  }
  if (playwright) {
    const failure = playwrightRegressionProof(body, marker);
    if (failure !== null) errors.push(`${label}: ${path} ${failure}`);
  }
  if (quint) {
    const failure = quintRegressionProof({ body, bugId: bug.id, path, files });
    if (failure !== null) errors.push(`${label}: ${path} ${failure}`);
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
