#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { evaluatePatchSecurity } from '../src/gate';

function argValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

function readPatchFromArgs(argv: readonly string[]): string {
  const patchPath = argValue(argv, '--patch');
  if (patchPath !== undefined) {
    return readFileSync(patchPath, 'utf8');
  }
  const base = argValue(argv, '--base');
  const head = argValue(argv, '--head');
  if (base === undefined || head === undefined) {
    throw new Error('Pass either --patch <file> or --base <sha> --head <sha>');
  }
  const diff = spawnSync(
    'git',
    ['diff', '--no-ext-diff', '--binary', `${base}...${head}`],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );
  if (diff.status !== 0) {
    throw new Error(`git diff failed: ${diff.stderr}`);
  }
  return diff.stdout;
}

if (import.meta.main) {
  try {
    const argv = process.argv.slice(2);
    const requireAutoMerge = argv.includes('--require-automerge');
    const patchText = readPatchFromArgs(argv);
    const verdict = evaluatePatchSecurity(patchText);
    process.stdout.write(`${JSON.stringify(verdict, null, 2)}\n`);
    const passed = requireAutoMerge
      ? verdict.allowedToAutoMerge
      : verdict.allowedToPublish;
    process.exit(passed ? 0 : 1);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`factory-security-gate error: ${message}`);
    process.exit(1);
  }
}
