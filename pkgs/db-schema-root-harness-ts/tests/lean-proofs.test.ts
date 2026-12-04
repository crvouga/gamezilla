import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAssuranceCase } from '@pkgs/db-schema-root-harness-ts/assurance-case-parse';
import {
  ALLOWED_AXIOMS,
  buildLean,
  forbiddenLeanConstructs,
  LEAN_ROOT,
  modulesInBuildOrder,
  printAxioms,
} from '@pkgs/db-schema-root-harness-ts/lean-proofs';
import { resolveToolchain } from '@pkgs/db-schema-root-harness-ts/toolchain';

const toolchain = resolveToolchain();
const modules = modulesInBuildOrder();

function citedLeanTheorems(): string[] {
  return loadAssuranceCase().invariants.flatMap((invariant) =>
    invariant.evidence.flatMap((item) =>
      item.kind === 'lean-theorem' ? [item.name] : []
    )
  );
}

describe('Lean proofs', () => {
  beforeAll(() => {
    const built = buildLean(toolchain);
    if (!built.ok) throw new Error(built.output);
  }, 300_000);

  test('every module elaborates with no error and no warning', () => {
    const built = buildLean(toolchain);
    expect(built.output).toBe('');
    expect(built.ok).toBe(true);
  }, 300_000);

  test('the proof modules use no escape hatch', () => {
    for (const module of modules) {
      const source = readFileSync(
        join(LEAN_ROOT, `${module.replaceAll('.', '/')}.lean`),
        'utf8'
      );
      expect({ module, found: forbiddenLeanConstructs(source) }).toEqual({
        module,
        found: [],
      });
    }
  });

  test('every cited theorem exists and rests only on the standard axioms', () => {
    const cited = citedLeanTheorems();
    const axioms = printAxioms(toolchain, [...new Set(cited)]);
    for (const name of new Set(cited)) {
      const used = axioms.get(name);
      expect({ name, found: used !== undefined }).toEqual({
        name,
        found: true,
      });
      for (const axiom of used ?? []) {
        expect({
          name,
          axiom,
          allowed: ALLOWED_AXIOMS.includes(axiom),
        }).toEqual({
          name,
          axiom,
          allowed: true,
        });
      }
    }
  }, 300_000);
});
