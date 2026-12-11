// @io-wall-ok process
import {
  NIGHTLY_TLC_TIMEOUT_MS,
  runTlc,
  type TlcOutcome,
} from '@pkgs/db-schema-root-harness-ts/tla-models';
import { resolveToolchain } from '@pkgs/db-schema-root-harness-ts/toolchain';

export const NIGHTLY_CONFIGS = [
  'safe-wide',
  'liveness-wide',
  'unlocked-read-wide',
] as const;

function report(config: string, outcome: TlcOutcome): boolean {
  const passed = outcome.kind === 'pass';
  const states = outcome.kind === 'pass' ? String(outcome.distinct) : '-';
  process.stdout.write(
    `${passed ? 'ok    ' : 'FAILED'} ${config}: ${states} distinct states\n`
  );
  if (!passed) console.error(outcome.output.slice(-4000));
  return passed;
}

if (import.meta.main) {
  const toolchain = resolveToolchain();
  const outcomes = NIGHTLY_CONFIGS.map((config) =>
    report(config, runTlc(toolchain, config, NIGHTLY_TLC_TIMEOUT_MS))
  );
  if (outcomes.includes(false)) process.exitCode = 1;
}
