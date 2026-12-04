// @io-wall-ok filesystem process

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Mutant = {
  readonly id: string;
  readonly file: string;
  readonly find: string;
  readonly replace: string;
  readonly test: string;
};

const REPO = join(import.meta.dirname, '../../..');
const PACKAGE = join(REPO, 'pkgs/sync-engine-harness-ts');

const MUTANTS: readonly Mutant[] = [
  {
    id: 'expired-credentials-wipe-queue',
    file: 'pkgs/sync-engine-client-ts/src/create-local-sync-engine.ts',
    find: '  if (state.options.isAuthRevoked(error)) {\n    state.revokePromise',
    replace:
      "  if (state.options.isAuthRevoked(error) || (error instanceof SyncApiAuthError && error.reason === 'expired')) {\n    state.revokePromise",
    test: 'tests/long-offline.property.test.ts',
  },
  {
    id: 'duplicate-mutation-applied-again',
    file: 'pkgs/sync-engine-server-ts/src/replay-mutation.ts',
    find: 'return claimed.length > 0;',
    replace: 'return claimed.length >= 0;',
    test: 'tests/long-offline.property.test.ts',
  },
  {
    id: 'offline-app-keeps-polling',
    file: 'pkgs/sync-engine-client-ts/src/subscription-runtime.ts',
    find: 'if (!this.running || !this.foregrounded || !this.lifecycle.isOnline())\n      return;\n    this.enqueue',
    replace:
      'if (!this.running || !this.foregrounded) return;\n    this.enqueue',
    test: 'tests/offline-quiet.test.ts',
  },
];

function bunTest(testFile: string): number | null {
  return spawnSync(
    process.execPath,
    [
      'test',
      '--tsconfig-override',
      '../../tsconfig.json',
      '--conditions=browser',
      '--conditions=development',
      '--preload',
      '@pkgs/bun-test-solid-client-ts/preload',
      testFile,
    ],
    { cwd: PACKAGE, timeout: 600_000, stdio: 'ignore' }
  ).status;
}

function survivors(): string[] {
  const survived: string[] = [];
  for (const mutant of MUTANTS) {
    const path = join(REPO, mutant.file);
    const original = readFileSync(path, 'utf8');
    if (!original.includes(mutant.find)) {
      survived.push(`${mutant.id}: the mutation site moved; update the script`);
      continue;
    }
    try {
      writeFileSync(path, original.replace(mutant.find, mutant.replace));
      if (bunTest(mutant.test) === 0) {
        survived.push(`${mutant.id}: ${mutant.test} still passes`);
      }
    } finally {
      writeFileSync(path, original);
    }
  }
  return survived;
}

const survived = survivors();
for (const mutant of MUTANTS) {
  const alive = survived.some((line) => line.startsWith(`${mutant.id}:`));
  process.stdout.write(`${alive ? 'SURVIVED' : 'killed  '} ${mutant.id}\n`);
}
if (survived.length > 0) {
  console.error(survived.join('\n'));
  process.exitCode = 1;
}
