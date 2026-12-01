#!/usr/bin/env bun
// @io-wall-ok
import { requireReleaseWorkflow } from '@libs/infra-server-ts/release-context';
import { REPO_ROOT } from '@libs/secrets-server-ts/paths';
import { runAsync } from '@libs/secrets-server-ts/subprocess';

const PHASE_TASKS = {
  build: ['@apps/product-ts#release:prepare'],
  indexes: ['@libs/runtime-server-ts#migrate:indexes'],
  full: ['@apps/product-ts#deploy', '@libs/runtime-server-ts#migrate:indexes'],
} as const;

const phase = process.argv[2];
if (phase !== 'build' && phase !== 'indexes' && phase !== 'full') {
  throw new Error('release.ts takes `build`, `indexes` or `full`');
}
requireReleaseWorkflow(process.env);
await runAsync(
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
