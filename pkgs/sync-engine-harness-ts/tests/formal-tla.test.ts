import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { TlcRun } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { runTlcPool } from '@pkgs/sync-engine-harness-ts/formal-tools';
import { z } from 'zod';

const checkSchema = z.object({
  id: z.string(),
  config: z.string(),
  kind: z.enum(['safety', 'liveness', 'mutant']),
  properties: z.array(z.string()).optional(),
  violates: z.string().optional(),
  violationMessage: z.string().optional(),
  expect: z.enum(['pass', 'violation']),
});

const tlaManifestSchema = z.object({ checks: z.array(checkSchema) });

const manifest = tlaManifestSchema.parse(
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../formal/tla/manifest.json'),
      'utf8'
    )
  )
);

const configs = [...new Set(manifest.checks.map((check) => check.config))];

const pooled = runTlcPool(configs);

test('every TLC configuration passes or fails exactly as the manifest says', async () => {
  const results = await pooled;
  const byConfig = new Map<string, TlcRun | { readonly error: string }>(
    configs.map((config, index) => [
      config,
      present(results[index], 'results[index]'),
    ])
  );
  for (const check of manifest.checks) {
    const result = present(
      byConfig.get(check.config),
      'byConfig.get(check.config)'
    );
    if ('error' in result) {
      expect(result.error, check.config).toBe('');
      continue;
    }
    const run: TlcRun = result;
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
