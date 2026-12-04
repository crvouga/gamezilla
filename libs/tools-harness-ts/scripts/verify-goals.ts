#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { validateRegister } from '../goal/goal-manifest';
import { readKnownBugs } from '../goal/known-bugs';
import { validateReadiness } from '../goal/self-service-readiness';

const ROOT = join(import.meta.dirname, '../../..');

function readRepoFile(path: string): string | null {
  try {
    return readFileSync(join(ROOT, path), 'utf8');
  } catch {
    return null;
  }
}

const args = new Set(process.argv.slice(2));
const knownBugs = readKnownBugs(ROOT);
const errors = [
  ...validateRegister({ knownBugs, read: readRepoFile }),
  ...validateReadiness({
    read: readRepoFile,
    exists: (path) => existsSync(join(ROOT, path)),
    knownBugIds: new Set(knownBugs.map((bug) => bug.id)),
  }),
];

if (args.has('--json')) {
  process.stdout.write(
    `${JSON.stringify({ knownBugs: knownBugs.length, errors }, null, 2)}\n`
  );
  process.exit(errors.length === 0 ? 0 : 1);
}

if (errors.length > 0) {
  console.error('known-bug gate failed:');
  for (const error of errors) console.error(`  ${error}`);
  process.exit(1);
}

process.stdout.write(`ok: ${knownBugs.length} known bugs guarded\n`);
