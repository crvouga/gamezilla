import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALLOWED_LEAN_AXIOMS,
  checkLean,
  forbiddenLeanConstructs,
} from '@pkgs/room-formal-harness-ts/formal-tools';
import {
  list,
  oneOf,
  parseWith,
  shape,
  text,
} from '@pkgs/room-formal-harness-ts/json-guard';

const LEAN_DIR = join(import.meta.dirname, '../formal/lean');
const SOURCE_DIR = join(LEAN_DIR, 'roomproofs');

function leanSources(): string[] {
  return [
    join(LEAN_DIR, 'roomproofs.lean'),
    ...readdirSync(SOURCE_DIR)
      .filter((name) => name.endsWith('.lean'))
      .map((name) => join(SOURCE_DIR, name)),
  ];
}

const manifest = parseWith(
  shape({
    toolchain: text,
    theorems: list(
      shape({
        id: text,
        name: text,
        file: text,
        claim: text,
        class: oneOf<'universal-room' | 'game-obligation' | 'negative'>([
          'universal-room',
          'game-obligation',
          'negative',
        ]),
      })
    ),
    notProved: list(text),
  }),
  JSON.parse(readFileSync(join(LEAN_DIR, 'manifest.json'), 'utf8')),
  'the Lean manifest'
);

test('the Lean sources contain no unproved or axiomatic escape hatch', () => {
  for (const path of leanSources()) {
    expect(forbiddenLeanConstructs(readFileSync(path, 'utf8')), path).toEqual(
      []
    );
  }
});

test('every Lean file is imported by the root module and carries no comments', () => {
  const root = readFileSync(join(LEAN_DIR, 'roomproofs.lean'), 'utf8');
  for (const name of readdirSync(SOURCE_DIR)) {
    if (name === 'axioms.lean' || !name.endsWith('.lean')) continue;
    expect(root, name).toContain(`import roomproofs.${name.slice(0, -5)}`);
  }
  for (const path of leanSources()) {
    const source = readFileSync(path, 'utf8');
    expect(source.includes('/-'), path).toBe(false);
    expect(/(^|\s)--/m.test(source), path).toBe(false);
  }
});

test('the manifest names each theorem once, in a file that declares it', () => {
  const names = manifest.theorems.map((theorem) => theorem.name);
  expect(new Set(names).size).toBe(names.length);
  expect(manifest.notProved.length).toBeGreaterThan(0);
  for (const theorem of manifest.theorems) {
    expect(theorem.claim.length, theorem.name).toBeGreaterThan(20);
    const declaration = theorem.name.replace(/^roomproofs\./, '');
    const source = readFileSync(join(LEAN_DIR, theorem.file), 'utf8');
    expect(source, theorem.name).toMatch(
      new RegExp(`theorem ${declaration}\\b`)
    );
  }
  expect(new Set(manifest.theorems.map((theorem) => theorem.class))).toEqual(
    new Set(['universal-room', 'game-obligation', 'negative'])
  );
});

const leanCheck = checkLean();

test('every theorem the manifest names is proved from at most the standard axioms', async () => {
  const lean = await leanCheck;
  expect(lean.built, lean.output).toBe(true);
  for (const theorem of manifest.theorems) {
    const axioms = lean.axiomsByTheorem.get(theorem.name);
    expect(
      axioms,
      `${theorem.name} is not checked by axioms.lean`
    ).toBeDefined();
    for (const axiom of axioms ?? []) {
      expect(
        ALLOWED_LEAN_AXIOMS.has(axiom),
        `${theorem.name} depends on ${axiom}`
      ).toBe(true);
    }
  }
  for (const checked of lean.axiomsByTheorem.keys()) {
    expect(
      manifest.theorems.some((theorem) => theorem.name === checked),
      `${checked} is checked but absent from the manifest`
    ).toBe(true);
  }
}, 240_000);
