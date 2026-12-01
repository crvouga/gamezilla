import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TlcRun } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { runTlcPool } from '@pkgs/sync-engine-harness-ts/formal-tools';

type Check = {
  readonly id: string;
  readonly config: string;
  readonly kind: 'safety' | 'liveness' | 'mutant';
  readonly properties?: readonly string[];
  readonly violates?: string;
  readonly violationMessage?: string;
  readonly expect: 'pass' | 'violation';
};

const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, '../formal/tla/manifest.json'), 'utf8')
) as { readonly checks: readonly Check[] };

const configs = [...new Set(manifest.checks.map((check) => check.config))];

const pooled = runTlcPool(configs);

test('every TLC configuration passes or fails exactly as the manifest says', async () => {
  const results = await pooled;
  const byConfig = new Map<string, TlcRun | { readonly error: string }>(
    configs.map((config, index) => [config, results[index]!])
  );
  for (const check of manifest.checks) {
    const result = byConfig.get(check.config)!;
    expect('error' in result ? result.error : '', check.config).toBe('');
    const run = result as TlcRun;
    if (check.expect === 'pass') {
      expect(run.exitCode, `${check.config}\n${run.output.slice(-1500)}`).toBe(
        0
      );
      expect(run.output, check.config).toContain(
        'Model checking completed. No error has been found.'
      );
      expect(run.distinctStates ?? 0, check.config).toBeGreaterThan(1);
    } else {
      expect(run.exitCode, `${check.config} must be violated`).not.toBe(0);
      expect(run.output, check.config).toContain(check.violationMessage ?? '');
    }
  }
}, 280_000);

test('the manifest lists a safety, a liveness and a mutant check, and every mutant names the property it violates', () => {
  const kinds = new Set(manifest.checks.map((check) => check.kind));
  expect([...kinds].sort()).toEqual(['liveness', 'mutant', 'safety']);
  for (const check of manifest.checks) {
    expect(check.expect === 'violation').toBe(check.kind === 'mutant');
    if (check.kind === 'mutant') {
      expect(check.violates).toBeDefined();
      expect(check.violationMessage).toBeDefined();
    }
  }
});
