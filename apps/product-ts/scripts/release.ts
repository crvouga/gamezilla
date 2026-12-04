#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireReleaseWorkflow } from '@libs/infra-server-ts/release-context';
import {
  dataOutputLines,
  parseClaimRecord,
} from '@libs/infra-server-ts/release-outputs';
import { REPO_ROOT } from '@libs/secrets-server-ts/paths';
import { runAsync } from '@libs/secrets-server-ts/subprocess';

const PHASE_TASKS = {
  build: ['@apps/product-ts#release:prepare'],
  claim: ['@libs/runtime-server-ts#release:claim'],
  data: ['@apps/product-ts#release:data'],
  indexes: ['@libs/runtime-server-ts#migrate:indexes', '--only'],
  full: ['@apps/product-ts#deploy', '@libs/runtime-server-ts#migrate:indexes'],
} as const;

type Phase = keyof typeof PHASE_TASKS;

function turbo(phase: Phase): Promise<unknown> {
  return runAsync(
    'bun',
    [
      'run',
      'libs/secrets-server-ts/scripts/secrets-run.ts',
      '--',
      'turbo',
      'run',
      ...PHASE_TASKS[phase],
    ],
    { cwd: REPO_ROOT, label: `Release pipeline (${phase})` }
  );
}

async function publishData(): Promise<void> {
  await turbo('claim');
  const outcome = parseClaimRecord(
    readFileSync(
      join(REPO_ROOT, 'libs/runtime-server-ts/.cache/release-data.json'),
      'utf8'
    )
  );
  if (outcome === 'superseded') {
    const lines = dataOutputLines(outcome);
    process.stdout.write(
      'A newer commit already claimed the release data; this commit publishes none.\n'
    );
    const output = process.env['GITHUB_OUTPUT'];
    if (output) appendFileSync(output, `${lines.join('\n')}\n`);
    return;
  }
  await turbo('data');
}

const phase = process.argv[2];
if (
  phase !== 'build' &&
  phase !== 'data' &&
  phase !== 'indexes' &&
  phase !== 'full'
) {
  throw new Error('release.ts takes `build`, `data`, `indexes` or `full`');
}
requireReleaseWorkflow(process.env);
if (phase === 'data') await publishData();
else await turbo(phase);
