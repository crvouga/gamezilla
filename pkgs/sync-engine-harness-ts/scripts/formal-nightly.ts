// @io-wall-ok filesystem process

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TlcRun } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { runTlcPool } from '@pkgs/sync-engine-harness-ts/formal-tools';

type NightlyCheck = {
  readonly id: string;
  readonly config: string;
  readonly expect: 'pass' | 'violation';
  readonly violationMessage?: string;
};

const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, '../formal/tla/manifest.json'), 'utf8')
) as { readonly nightly: readonly NightlyCheck[] };

const NIGHTLY_LIMITS = { heapMb: 3072, timeoutMs: 25 * 60_000 };
const only = process.argv[2];
const checks = manifest.nightly.filter(
  (check) => only === undefined || check.id === only
);
const results = await runTlcPool(
  checks.map((check) => check.config),
  NIGHTLY_LIMITS
);
let failed = false;
for (const [index, check] of checks.entries()) {
  const result = results[index]!;
  const run = 'error' in result ? undefined : (result as TlcRun);
  const passed =
    run !== undefined &&
    (check.expect === 'pass'
      ? run.exitCode === 0
      : run.exitCode !== 0 &&
        run.output.includes(check.violationMessage ?? ''));
  console.log(
    `${passed ? 'ok    ' : 'FAILED'} ${check.id} (${check.config}): ${String(run?.distinctStates ?? 'no run')} distinct states`
  );
  if (!passed) {
    failed = true;
    console.error(run?.output.slice(-2000) ?? JSON.stringify(result));
  }
}
if (failed) process.exitCode = 1;
