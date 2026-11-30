#!/usr/bin/env bun
// @io-wall-ok — Release workflow entry; validate before credentials or tasks run.
import { requireReleaseWorkflow } from '@libs/infra-server-ts/release-context';
import { REPO_ROOT } from '@libs/secrets-server-ts/paths';
import { runAsync } from '@libs/secrets-server-ts/subprocess';

requireReleaseWorkflow(process.env);
await runAsync(
  'bun',
  [
    'run',
    'libs/secrets-server-ts/scripts/secrets-run.ts',
    '--',
    'turbo',
    'run',
    '@apps/product-ts#deploy',
    '@libs/runtime-server-ts#migrate:indexes',
  ],
  { cwd: REPO_ROOT, label: 'Release pipeline' }
);
