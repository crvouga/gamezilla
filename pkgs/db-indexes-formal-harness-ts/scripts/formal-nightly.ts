// @io-wall-ok process
import {
  checkHolds,
  TLA_CHECKS,
} from '@pkgs/db-indexes-formal-harness-ts/tla-checks';
import {
  NIGHTLY_TLC_TIMEOUT_MS,
  runTlc,
} from '@pkgs/db-indexes-formal-harness-ts/tlc';

function runCheck(check: (typeof TLA_CHECKS)[number]): boolean {
  const run = runTlc(check.config, NIGHTLY_TLC_TIMEOUT_MS);
  const held = !('error' in run) && checkHolds(check, run);
  const states = 'error' in run ? '-' : String(run.distinctStates ?? '-');
  process.stdout.write(
    `${held ? 'ok    ' : 'FAILED'} ${check.id} ${check.config}: ${states} distinct states\n`
  );
  if (!held)
    console.error('error' in run ? run.error : run.output.slice(-4000));
  return held;
}

if (import.meta.main) {
  const held = TLA_CHECKS.filter((check) => check.nightly).map(runCheck);
  if (held.includes(false)) process.exitCode = 1;
}
