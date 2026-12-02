// @io-wall-ok filesystem process

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { TlcRun } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { runTlcPool } from '@pkgs/sync-engine-harness-ts/formal-tools';

type NightlyCheck = {
  readonly id: string;
  readonly config: string;
  readonly expect: 'pass' | 'violation';
  readonly violationMessage?: string;
};

type NightlyManifest = { readonly nightly: readonly NightlyCheck[] };

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function hasNightlyFields(value: object): boolean {
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'config' in value &&
    typeof value.config === 'string' &&
    'expect' in value &&
    (value.expect === 'pass' || value.expect === 'violation')
  );
}

function isNightlyCheck(value: unknown): value is NightlyCheck {
  if (typeof value !== 'object' || value === null) return false;
  return (
    hasNightlyFields(value) &&
    (!('violationMessage' in value) || isOptionalString(value.violationMessage))
  );
}

function parseNightlyManifest(raw: string): NightlyManifest {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('nightly' in parsed) ||
    !Array.isArray(parsed.nightly) ||
    !parsed.nightly.every(isNightlyCheck)
  ) {
    throw new Error('formal/tla/manifest.json has no valid nightly checks');
  }
  return { nightly: parsed.nightly };
}

const manifest = parseNightlyManifest(
  readFileSync(join(import.meta.dirname, '../formal/tla/manifest.json'), 'utf8')
);

const NIGHTLY_LIMITS = { heapMb: 3072, timeoutMs: 25 * 60_000 };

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
  console.log(
    `${passed ? 'ok    ' : 'FAILED'} ${check.id} (${check.config}): ${String(run?.distinctStates ?? 'no run')} distinct states`
  );
  if (!passed) {
    console.error(run?.output.slice(-2000) ?? JSON.stringify(result));
  }
  return passed;
}

async function runNightlyChecks(only: string | undefined): Promise<boolean> {
  const checks = manifest.nightly.filter(
    (check) => only === undefined || check.id === only
  );
  const results = await runTlcPool(
    checks.map((check) => check.config),
    NIGHTLY_LIMITS
  );
  const outcomes = checks.map((check, index) =>
    reportCheck(check, present(results[index], 'results[index]'))
  );
  return outcomes.every(Boolean);
}

if (!(await runNightlyChecks(process.argv[2]))) process.exitCode = 1;
