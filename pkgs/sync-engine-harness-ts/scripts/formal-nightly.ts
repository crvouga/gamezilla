// @io-wall-ok filesystem process

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TlcRun } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { runTlcPool } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { z } from 'zod';

const NightlyCheckSchema = z.object({
  id: z.string(),
  config: z.string(),
  expect: z.enum(['pass', 'violation']),
  violationMessage: z.string().optional(),
});

const NightlyManifestSchema = z.object({
  nightly: z.array(NightlyCheckSchema),
});

type NightlyCheck = z.output<typeof NightlyCheckSchema>;

const NIGHTLY_LIMITS = { heapMb: 3072, timeoutMs: 25 * 60_000 };

function nightlyPassed(check: NightlyCheck, run: TlcRun | undefined): boolean {
  if (run === undefined) return false;
  if (check.expect === 'pass') return run.exitCode === 0;
  return (
    run.exitCode !== 0 && run.output.includes(check.violationMessage ?? '')
  );
}

async function runNightlyChecks(): Promise<boolean> {
  const manifest = NightlyManifestSchema.parse(
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../formal/tla/manifest.json'),
        'utf8'
      )
    )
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
    const result = results[index];
    if (result === undefined) {
      throw new Error(`no TLC result for nightly check ${check.id}`);
    }
    const run = 'error' in result ? undefined : result;
    const passed = nightlyPassed(check, run);
    process.stdout.write(
      `${passed ? 'ok    ' : 'FAILED'} ${check.id} (${check.config}): ${String(run?.distinctStates ?? 'no run')} distinct states\n`
    );
    if (!passed) {
      failed = true;
      console.error(run?.output.slice(-2000) ?? JSON.stringify(result));
    }
  }
  return failed;
}

if (await runNightlyChecks()) process.exitCode = 1;
