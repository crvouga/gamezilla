import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assuranceViolations,
  CLASSIFICATIONS,
  type Context,
  type Invariant,
  loadAssuranceCase,
  REQUIRED_INVARIANTS,
  strongest,
  tlaCheckGuard,
  wallSource,
} from '@pkgs/room-formal-harness-ts/assurance-case';
import { FORMAL_DIR } from '@pkgs/room-formal-harness-ts/formal-tools';
import {
  list,
  parseWith,
  shape,
  text,
} from '@pkgs/room-formal-harness-ts/json-guard';
import { required } from '@pkgs/room-formal-harness-ts/required';

const leanDir = join(FORMAL_DIR, 'lean');
const proofDir = join(leanDir, 'roomproofs');
const leanManifest = parseWith(
  shape({ theorems: list(shape({ name: text })) }),
  JSON.parse(readFileSync(join(leanDir, 'manifest.json'), 'utf8')),
  'the Lean manifest'
);
const tlaDir = join(FORMAL_DIR, 'tla');
const tlaManifest = parseWith(
  shape({ checks: list(tlaCheckGuard), nightly: list(tlaCheckGuard) }),
  JSON.parse(readFileSync(join(tlaDir, 'manifest.json'), 'utf8')),
  'the TLA manifest'
);

const context: Context = {
  source: wallSource,
  leanTheorems: new Set(leanManifest.theorems.map((theorem) => theorem.name)),
  leanSource: readdirSync(proofDir)
    .filter((name) => name.endsWith('.lean'))
    .map((name) => readFileSync(join(proofDir, name), 'utf8'))
    .join('\n'),
  tlaSource: readFileSync(join(tlaDir, 'room.tla'), 'utf8'),
  tlaChecks: new Map(
    [...tlaManifest.checks, ...tlaManifest.nightly].map((check) => [
      check.id,
      check,
    ])
  ),
};

const assurance = loadAssuranceCase();

describe('the machine-readable assurance case', () => {
  test('every invariant is backed by evidence that exists and is classified honestly', () => {
    expect(assuranceViolations(assurance, context)).toEqual([]);
  });

  test('every required invariant is present', () => {
    expect(assurance.invariants.map((invariant) => invariant.id)).toEqual(
      expect.arrayContaining([...REQUIRED_INVARIANTS])
    );
  });

  test('no invariant is claimed as proven unless a Lean theorem supports it', () => {
    for (const invariant of assurance.invariants) {
      const proven = invariant.claim === 'machine-checked-proof';
      const hasProof = invariant.evidence.some(
        (item) => item.kind === 'lean-theorem'
      );
      expect({ id: invariant.id, ok: !proven || hasProof }).toEqual({
        id: invariant.id,
        ok: true,
      });
      expect(CLASSIFICATIONS).toContain(invariant.claim);
      expect(strongest(invariant.evidence)).toBe(invariant.claim);
    }
  });
});

describe('the machine-readable assurance case: claims against evidence', () => {
  test('a claim stronger than its evidence is reported', () => {
    const weak = assurance.invariants.find(
      (invariant) => invariant.claim !== 'machine-checked-proof'
    );
    expect(weak).toBeDefined();
    const inflated = {
      ...assurance,
      invariants: assurance.invariants.map((invariant) =>
        invariant.id === weak?.id
          ? { ...invariant, claim: 'machine-checked-proof' as const }
          : invariant
      ),
    };
    expect(assuranceViolations(inflated, context).join('\n')).toContain(
      'claims machine-checked-proof'
    );
  });

  test('evidence that does not exist is reported', () => {
    const [first, ...rest] = assurance.invariants;
    const broken = {
      ...assurance,
      invariants: [
        {
          ...required(first, 'first'),
          evidence: [
            ...required(first, 'first').evidence,
            {
              kind: 'lean-theorem' as const,
              name: 'roomproofs.no_such_theorem',
              classification: 'machine-checked-proof' as const,
            },
            {
              kind: 'test' as const,
              role: 'unit' as const,
              file: 'pkgs/room-formal-harness-ts/package.json',
              name: 'a test name that appears nowhere 9f3b',
              classification: 'empirical' as const,
            },
          ],
        },
        ...rest,
      ],
    };
    const text = assuranceViolations(broken, context).join('\n');
    expect(text).toContain('no_such_theorem');
    expect(text).toContain('9f3b');
  });
});

function hasUnverifiedEvidence(invariant: Invariant): boolean {
  return invariant.evidence.some((item) => item.kind === 'unverified');
}

describe('the machine-readable assurance case: open items and threats', () => {
  test('an unverified item must be written down as a limitation', () => {
    const open = assurance.invariants.filter(hasUnverifiedEvidence);
    expect(open.length).toBeGreaterThan(0);
    for (const invariant of open)
      expect(invariant.limitations.length).toBeGreaterThan(0);
  });

  test('every threat names the invariants that answer it and says plainly what is not prevented', () => {
    const controls = new Set(assurance.threats.map((threat) => threat.control));
    expect(controls.has('prevented')).toBe(true);
    expect(controls.has('mitigated')).toBe(true);
    expect(controls.has('out-of-scope')).toBe(true);
    for (const threat of assurance.threats)
      expect(threat.invariants.length, threat.id).toBeGreaterThan(0);
  });
});
