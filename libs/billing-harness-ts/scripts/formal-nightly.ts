// @io-wall-ok process

import { present } from '@libs/billing-harness-ts/present-value';
import type { ManifestCheck } from '@libs/billing-harness-ts/reconciliation-manifest';
import { readReconciliationManifest } from '@libs/billing-harness-ts/reconciliation-manifest';
import {
  NIGHTLY_LIMITS,
  runTlcPool,
  type TlcResult,
  type TlcRun,
} from '@libs/billing-harness-ts/reconciliation-tlc';

function selectedChecks(only: string | undefined): readonly ManifestCheck[] {
  return readReconciliationManifest().nightly.filter(
    (check) => only === undefined || check.id === only
  );
}

function checkPassed(check: ManifestCheck, run: TlcRun | undefined): boolean {
  if (run === undefined) return false;
  if (check.expect === 'pass')
    return (
      run.exitCode === 0 &&
      run.output.includes('Model checking completed. No error has been found.')
    );
  return (
    run.exitCode !== 0 && run.output.includes(check.violationMessage ?? '')
  );
}

function reportCheck(check: ManifestCheck, result: TlcResult): boolean {
  const run = 'error' in result ? undefined : result;
  const passed = checkPassed(check, run);
  process.stdout.write(
    `${passed ? 'ok    ' : 'FAILED'} ${check.id} (${check.config}): ${String(run?.distinctStates ?? 'no run')} distinct states\n`
  );
  if (!passed)
    console.error(run?.output.slice(-2000) ?? JSON.stringify(result));
  return passed;
}

async function main(): Promise<void> {
  const checks = selectedChecks(process.argv[2]);
  const results = await runTlcPool(
    checks.map((check) => check.config),
    NIGHTLY_LIMITS,
    'nightly'
  );
  const outcomes = checks.map((check, index) =>
    reportCheck(check, present(results[index], 'results[index]'))
  );
  if (outcomes.includes(false)) process.exitCode = 1;
}

await main();
