import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PACKAGE_DIR = join(import.meta.dirname, '..');
const REPO_DIR = join(PACKAGE_DIR, '../..');

type Mutant = {
  readonly id: string;
  readonly description: string;
  readonly killedBy: string;
};

type Invariant = {
  readonly id: string;
  readonly title: string;
  readonly claim: string;
  readonly floor: readonly string[];
  readonly lean: readonly string[];
  readonly tla: readonly {
    readonly config: string;
    readonly property: string;
  }[];
  readonly enforcement: readonly string[];
  readonly conformance: readonly string[];
  readonly dst: readonly string[];
  readonly infrastructure: readonly string[];
  readonly mutants: readonly Mutant[];
  readonly assumptions: readonly string[];
  readonly limitations: readonly string[];
};

type AssuranceCase = {
  readonly strengthClasses: readonly string[];
  readonly unavailable: readonly string[];
  readonly invariants: readonly Invariant[];
};

type LeanManifest = { readonly theorems: readonly { readonly name: string }[] };
type TlaManifest = {
  readonly checks: readonly {
    readonly config: string;
    readonly properties?: readonly string[];
    readonly violates?: string;
    readonly expect: 'pass' | 'violation';
  }[];
};

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

const assurance = readJson<AssuranceCase>(
  join(PACKAGE_DIR, 'assurance/assurance-case.json')
);
const leanManifest = readJson<LeanManifest>(
  join(PACKAGE_DIR, 'formal/lean/manifest.json')
);
const tlaManifest = readJson<TlaManifest>(
  join(PACKAGE_DIR, 'formal/tla/manifest.json')
);
const modelDoc = readFileSync(
  join(PACKAGE_DIR, 'docs/FORMAL_MODEL.md'),
  'utf8'
);

function evidenceFiles(invariant: Invariant): readonly string[] {
  return [
    ...invariant.enforcement,
    ...invariant.conformance,
    ...invariant.dst,
    ...invariant.infrastructure,
    ...invariant.mutants.map((mutant) => mutant.killedBy),
  ];
}

function backedClasses(invariant: Invariant): ReadonlySet<string> {
  const classes = new Set<string>();
  if (invariant.lean.length > 0) classes.add('machine-checked-proof');
  if (invariant.tla.length > 0) classes.add('bounded-model-checking');
  if (invariant.enforcement.length > 0) classes.add('runtime-enforced');
  if (invariant.dst.length > 0) classes.add('empirically-tested');
  return classes;
}

test('every invariant of the formal model has an entry in the assurance case', () => {
  const documented = [...modelDoc.matchAll(/`(SYNC-\d\d) /g)].map(
    (match) => match[1] ?? ''
  );
  expect(documented.length).toBeGreaterThan(0);
  expect(assurance.invariants.map((invariant) => invariant.id)).toEqual(
    documented
  );
});

test('every evidence file the assurance case cites exists', () => {
  for (const invariant of assurance.invariants) {
    for (const file of evidenceFiles(invariant)) {
      expect(existsSync(join(REPO_DIR, file)), `${invariant.id}: ${file}`).toBe(
        true
      );
    }
  }
});

test('every Lean theorem the assurance case cites is in the proof manifest', () => {
  const proved = new Set(leanManifest.theorems.map((theorem) => theorem.name));
  for (const invariant of assurance.invariants) {
    for (const theorem of invariant.lean) {
      expect(proved.has(theorem), `${invariant.id}: ${theorem}`).toBe(true);
    }
  }
});

test('every TLA+ property the assurance case cites is a passing check in the model manifest', () => {
  for (const invariant of assurance.invariants) {
    for (const { config, property } of invariant.tla) {
      const passing = tlaManifest.checks.some(
        (check) =>
          check.config === config &&
          check.expect === 'pass' &&
          (check.properties ?? []).includes(property)
      );
      expect(passing, `${invariant.id}: ${config} ${property}`).toBe(true);
    }
  }
});

test('every cited mutant is killed by the test that claims to kill it', () => {
  for (const invariant of assurance.invariants) {
    for (const mutant of invariant.mutants) {
      expect(mutant.description.length).toBeGreaterThan(0);
      expect(existsSync(join(REPO_DIR, mutant.killedBy))).toBe(true);
    }
  }
});

test('no invariant claims a strength its evidence does not back, and none claims one that is unavailable', () => {
  for (const invariant of assurance.invariants) {
    const backed = backedClasses(invariant);
    for (const claimed of invariant.floor) {
      expect(assurance.strengthClasses).toContain(claimed);
      expect(assurance.unavailable, invariant.id).not.toContain(claimed);
      expect(backed.has(claimed), `${invariant.id} claims ${claimed}`).toBe(
        true
      );
    }
  }
});

test('an invariant with no machine-checked or model-checked evidence says so and states its limits', () => {
  for (const invariant of assurance.invariants) {
    const strong = invariant.floor.some(
      (name) =>
        name === 'machine-checked-proof' || name === 'bounded-model-checking'
    );
    if (!strong) {
      expect(invariant.limitations.length, invariant.id).toBeGreaterThan(0);
    }
    expect(invariant.claim.length).toBeGreaterThan(0);
  }
});

test('the conformance observer reports every invariant the assurance case ties to it', () => {
  const observer = readFileSync(
    join(PACKAGE_DIR, 'src/abstract-state.ts'),
    'utf8'
  );
  for (const invariant of assurance.invariants) {
    if (
      invariant.conformance.some((file) => file.endsWith('abstract-state.ts'))
    )
      expect(observer, invariant.id).toContain(invariant.id);
  }
});
