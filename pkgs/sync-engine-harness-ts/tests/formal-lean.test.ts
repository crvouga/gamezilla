import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALLOWED_LEAN_AXIOMS,
  checkLean,
} from '@pkgs/sync-engine-harness-ts/formal-tools';
import { z } from 'zod';

const LEAN_DIR = join(import.meta.dirname, '../formal/lean');
const FORBIDDEN =
  /\b(sorry|admit|axiom|native_decide|unsafe|implemented_by|partial|opaque|extern)\b/;

const leanManifestSchema = z.object({
  toolchain: z.string(),
  theorems: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      file: z.string(),
    })
  ),
});

function leanSources(): string[] {
  return readdirSync(join(LEAN_DIR, 'syncproofs'))
    .filter((name) => name.endsWith('.lean'))
    .map((name) => join(LEAN_DIR, 'syncproofs', name));
}

test('the Lean sources contain no unproved or axiomatic escape hatch', () => {
  for (const path of leanSources()) {
    const stripped = readFileSync(path, 'utf8')
      .replace(/\/-[\s\S]*?-\//g, '')
      .replace(/--.*$/gm, '');
    expect(FORBIDDEN.exec(stripped)?.[0] ?? null, path).toBeNull();
  }
});

const leanCheck = checkLean();

test('every theorem the manifest names is proved from at most the standard axioms', async () => {
  const manifest = leanManifestSchema.parse(
    JSON.parse(readFileSync(join(LEAN_DIR, 'manifest.json'), 'utf8'))
  );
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
