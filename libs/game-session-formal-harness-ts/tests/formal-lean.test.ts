import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  field,
  items,
  text,
  texts,
} from '@libs/game-session-formal-harness-ts/formal-json';
import {
  ALLOWED_LEAN_AXIOMS,
  buildLean,
  leanAxioms,
} from '@libs/game-session-formal-harness-ts/lean';
import {
  forbiddenLeanConstructs,
  leanSourceFiles,
} from '@libs/game-session-formal-harness-ts/lean-sources';
import {
  LEAN_DIR,
  LEAN_SOURCE_DIR,
} from '@libs/game-session-formal-harness-ts/paths';

const NOT_IMPORTED_BY_ROOT = new Set(['axioms.lean', 'vectors.lean']);

const manifestJson: unknown = JSON.parse(
  readFileSync(join(LEAN_DIR, 'manifest.json'), 'utf8')
);
const theorems = items(field(manifestJson, 'theorems'), 'theorems').map(
  (entry) => ({
    id: text(field(entry, 'id'), 'id'),
    name: text(field(entry, 'name'), 'name'),
    file: text(field(entry, 'file'), 'file'),
    kind: text(field(entry, 'class'), 'class'),
    claim: text(field(entry, 'claim'), 'claim'),
  })
);
const notProved = texts(field(manifestJson, 'notProved'), 'notProved');

describe('Lean proofs of game session compaction', () => {
  const build = buildLean();

  test('every module elaborates with no error and no warning', () => {
    expect(build.ok, build.output).toBe(true);
  }, 300_000);

  test('the proofs use no escape hatch and carry no comments', () => {
    for (const path of leanSourceFiles()) {
      const source = readFileSync(path, 'utf8');
      expect(forbiddenLeanConstructs(source), path).toEqual([]);
      expect(source.includes('/-'), path).toBe(false);
      expect(/(^|\s)--/m.test(source), path).toBe(false);
    }
  });

  test('the root module imports every proof file', () => {
    const root = readFileSync(join(LEAN_DIR, 'sessionproofs.lean'), 'utf8');
    for (const name of readdirSync(LEAN_SOURCE_DIR)) {
      if (!name.endsWith('.lean') || NOT_IMPORTED_BY_ROOT.has(name)) continue;
      expect(root, name).toContain(`import sessionproofs.${name.slice(0, -5)}`);
    }
  });

  test('the manifest names each theorem once, in the file that declares it, and states what is not proved', () => {
    const names = theorems.map((theorem) => theorem.name);
    expect(new Set(names).size).toBe(names.length);
    expect(notProved.length).toBeGreaterThan(3);
    for (const theorem of theorems) {
      expect(theorem.claim.length, theorem.name).toBeGreaterThan(40);
      const declaration = theorem.name.replace(/^sessionproofs\./, '');
      const source = readFileSync(join(LEAN_DIR, theorem.file), 'utf8');
      expect(source, theorem.name).toMatch(
        new RegExp(`^theorem ${declaration}\\b`, 'm')
      );
    }
    expect(new Set(theorems.map((theorem) => theorem.kind))).toEqual(
      new Set(['fold', 'lemma', 'witness'])
    );
  });

  test('every theorem in the manifest rests only on the standard axioms', () => {
    expect(build.ok, build.output).toBe(true);
    const axioms = leanAxioms();
    expect([...axioms.keys()].sort()).toEqual(
      theorems.map((theorem) => theorem.name).sort()
    );
    for (const [name, used] of axioms) {
      for (const axiom of used) {
        expect(ALLOWED_LEAN_AXIOMS.has(axiom), `${name} uses ${axiom}`).toBe(
          true
        );
      }
    }
  }, 300_000);
});
