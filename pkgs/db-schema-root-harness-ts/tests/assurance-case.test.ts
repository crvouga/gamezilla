import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assuranceViolations,
  CLASSIFICATIONS,
  loadAssuranceCase,
  REQUIRED_INVARIANTS,
  strongest,
  wallSource,
} from '@pkgs/db-schema-root-harness-ts/assurance-case';
import { FORMAL_ROOT } from '@pkgs/db-schema-root-harness-ts/toolchain';

const leanDir = join(FORMAL_ROOT, 'lean', 'dbschema');
const leanSources = readdirSync(leanDir)
  .filter((name) => name.endsWith('.lean'))
  .map((name) => readFileSync(join(leanDir, name), 'utf8'));
const tlaDir = join(FORMAL_ROOT, 'tla');
const cfgs = new Map(
  readdirSync(tlaDir)
    .filter((name) => name.endsWith('.cfg'))
    .map((name) => [
      name.replace(/\.cfg$/, ''),
      readFileSync(join(tlaDir, name), 'utf8'),
    ])
);
const context = {
  source: wallSource,
  leanSources,
  tlaSource: readFileSync(join(tlaDir, 'reconcile.tla'), 'utf8'),
  cfgs,
};

describe('the machine-readable assurance case', () => {
  const assurance = loadAssuranceCase();

  test('every invariant is backed by evidence that exists and is classified honestly', () => {
    expect(assuranceViolations(assurance, context)).toEqual([]);
  });

  test('every required invariant is present', () => {
    expect(assurance.invariants.map((i) => i.id)).toEqual(
      expect.arrayContaining([...REQUIRED_INVARIANTS])
    );
  });

  test('no invariant is described as proven unless a Lean theorem supports it', () => {
    for (const invariant of assurance.invariants) {
      const hasProof = invariant.evidence.some(
        (e) => e.kind === 'lean-theorem'
      );
      expect({
        id: invariant.id,
        ok: invariant.claim !== 'machine-checked-proof' || hasProof,
      }).toEqual({
        id: invariant.id,
        ok: true,
      });
      expect(CLASSIFICATIONS).toContain(invariant.claim);
      expect(strongest(invariant.evidence)).toBe(invariant.claim);
    }
  });

  test('a claim stronger than its evidence is reported', () => {
    const inflated = {
      ...assurance,
      invariants: assurance.invariants.map((invariant, at) =>
        at === 0
          ? { ...invariant, claim: 'machine-checked-proof' as const }
          : invariant
      ),
    };
    const first = assurance.invariants[0];
    if (first?.claim !== 'machine-checked-proof') {
      expect(assuranceViolations(inflated, context).join('\n')).toContain(
        'claims machine-checked-proof'
      );
    }
  });

  test('a missing theorem, a missing test and an unknown operation are reported', () => {
    const broken = {
      ...assurance,
      invariants: assurance.invariants.map((invariant, at) =>
        at === 0
          ? {
              ...invariant,
              evidence: [
                ...invariant.evidence,
                {
                  kind: 'lean-theorem' as const,
                  name: 'DbSchema.not_a_theorem',
                  classification: 'machine-checked-proof' as const,
                },
                {
                  kind: 'test' as const,
                  role: 'unit' as const,
                  file: 'pkgs/db-schema-root-harness-ts/tests/conformance.test.ts',
                  name: 'no such test',
                  classification: 'empirical' as const,
                },
              ],
            }
          : invariant
      ),
      operations: assurance.operations.slice(1),
    };
    const report = assuranceViolations(broken, context).join('\n');
    expect(report).toContain('no Lean theorem DbSchema.not_a_theorem');
    expect(report).toContain('no test named no such test');
    expect(report).toContain('has no assurance entry');
  });
});
