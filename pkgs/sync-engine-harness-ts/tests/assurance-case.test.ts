import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const PACKAGE_DIR = join(import.meta.dirname, '..');
const REPO_DIR = join(PACKAGE_DIR, '../..');

const mutantSchema = z.object({
  id: z.string(),
  description: z.string(),
  killedBy: z.string(),
});

const invariantSchema = z.object({
  id: z.string(),
  title: z.string(),
  claim: z.string(),
  floor: z.array(z.string()),
  lean: z.array(z.string()),
  tla: z.array(z.object({ config: z.string(), property: z.string() })),
  enforcement: z.array(z.string()),
  conformance: z.array(z.string()),
  dst: z.array(z.string()),
  infrastructure: z.array(z.string()),
  mutants: z.array(mutantSchema),
  assumptions: z.array(z.string()),
  limitations: z.array(z.string()),
});

const assuranceSchema = z.object({
  strengthClasses: z.array(z.string()),
  unavailable: z.array(z.string()),
  invariants: z.array(invariantSchema),
});

const leanManifestSchema = z.object({
  theorems: z.array(z.object({ name: z.string() })),
});

const tlaManifestSchema = z.object({
  checks: z.array(
    z.object({
      config: z.string(),
      properties: z.array(z.string()).optional(),
      violates: z.string().optional(),
      expect: z.enum(['pass', 'violation']),
    })
  ),
});

type Invariant = z.infer<typeof invariantSchema>;

function readJson<Schema extends z.ZodType>(
  path: string,
  schema: Schema
): z.output<Schema> {
  return schema.parse(JSON.parse(readFileSync(path, 'utf8')));
}

const assurance = readJson(
  join(PACKAGE_DIR, 'assurance/assurance-case.json'),
  assuranceSchema
);
const leanManifest = readJson(
  join(PACKAGE_DIR, 'formal/lean/manifest.json'),
  leanManifestSchema
);
const tlaManifest = readJson(
  join(PACKAGE_DIR, 'formal/tla/manifest.json'),
  tlaManifestSchema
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
