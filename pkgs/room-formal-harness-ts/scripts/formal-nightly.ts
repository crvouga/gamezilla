// @io-wall-ok filesystem process

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TlcRun } from '@pkgs/room-formal-harness-ts/formal-tools';
import {
  NIGHTLY_LIMITS,
  runTlcPool,
} from '@pkgs/room-formal-harness-ts/formal-tools';
import {
  type Infer,
  list,
  oneOf,
  optional,
  parseWith,
  shape,
  text,
} from '@pkgs/room-formal-harness-ts/json-guard';
import { required } from '@pkgs/room-formal-harness-ts/required';

const manifestGuard = shape({
  nightly: list(
    shape({
      id: text,
      config: text,
      expect: oneOf<'pass' | 'violation'>(['pass', 'violation']),
      violationMessage: optional(text),
    })
  ),
});

type NightlyCheck = Infer<typeof manifestGuard>['nightly'][number];

function reportCheck(
  check: NightlyCheck,
  result: TlcRun | { readonly error: string }
): boolean {
  const run = 'error' in result ? undefined : result;
  const passed =
    run !== undefined &&
    (check.expect === 'pass'
      ? run.exitCode === 0
      : run.exitCode !== 0 &&
        run.output.includes(check.violationMessage ?? ''));
  process.stdout.write(
    `${passed ? 'ok    ' : 'FAILED'} ${check.id} (${check.config}): ${String(run?.distinctStates ?? 'no run')} distinct states\n`
  );
  if (!passed)
    console.error(run?.output.slice(-2000) ?? JSON.stringify(result));
  return !passed;
}

async function main(): Promise<void> {
  const manifest = parseWith(
    manifestGuard,
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../formal/tla/manifest.json'),
        'utf8'
      )
    ),
    'the TLA manifest'
  );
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
    const result = required(results[index], 'results[index]');
    if (reportCheck(check, result)) failed = true;
  }
  if (failed) process.exitCode = 1;
}

await main();
