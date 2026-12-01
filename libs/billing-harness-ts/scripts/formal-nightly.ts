// @io-wall-ok filesystem process

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  NIGHTLY_LIMITS,
  RECONCILIATION_TLA_DIR,
  runTlcPool,
  type TlcRun,
} from '@libs/billing-harness-ts/reconciliation-tlc';

type NightlyCheck = {
  readonly id: string;
  readonly config: string;
  readonly expect: 'pass' | 'violation';
  readonly violationMessage?: string;
};

const manifest = JSON.parse(
  readFileSync(join(RECONCILIATION_TLA_DIR, 'manifest.json'), 'utf8')
) as { readonly nightly: readonly NightlyCheck[] };

const only = process.argv[2];
const checks = manifest.nightly.filter(
  (check) => only === undefined || check.id === only
);
const results = await runTlcPool(
  checks.map((check) => check.config),
  NIGHTLY_LIMITS,
  'nightly'
);
let failed = false;
for (const [index, check] of checks.entries()) {
  const result = results[index]!;
  const run = 'error' in result ? undefined : (result as TlcRun);
  const passed =
    run !== undefined &&
    (check.expect === 'pass'
      ? run.exitCode === 0 &&
        run.output.includes(
          'Model checking completed. No error has been found.'
        )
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
