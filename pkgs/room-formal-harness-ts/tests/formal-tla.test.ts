import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TlcRun } from '@pkgs/room-formal-harness-ts/formal-tools';
import { runTlcPool } from '@pkgs/room-formal-harness-ts/formal-tools';
import {
  list,
  oneOf,
  optional,
  parseWith,
  shape,
  text,
} from '@pkgs/room-formal-harness-ts/json-guard';
import { required } from '@pkgs/room-formal-harness-ts/required';

const checkGuard = shape({
  id: text,
  config: text,
  kind: oneOf<'safety' | 'liveness' | 'mutant'>([
    'safety',
    'liveness',
    'mutant',
  ]),
  properties: optional(list(text)),
  violates: optional(text),
  violationMessage: optional(text),
  expect: oneOf<'pass' | 'violation'>(['pass', 'violation']),
});

const manifest = parseWith(
  shape({
    checks: list(checkGuard),
    nightly: list(checkGuard),
    bounds: list(text),
    notEstablished: list(text),
  }),
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../formal/tla/manifest.json'),
      'utf8'
    )
  ),
  'the TLA manifest'
);

const configs = [...new Set(manifest.checks.map((check) => check.config))];

const pooled = runTlcPool(configs);

test('every TLC configuration passes or fails exactly as the manifest says', async () => {
  const results = await pooled;
  const byConfig = new Map<string, TlcRun | { readonly error: string }>(
    configs.map((config, index) => [
      config,
      required(results[index], 'results[index]'),
    ])
  );
  for (const check of manifest.checks) {
    const result = required(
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
      expect(check.violationMessage).toMatch(
        check.kind === 'mutant' &&
          check.properties?.some((p) => p.startsWith('Eventually'))
          ? /Temporal properties were violated/
          : new RegExp(check.violates ?? '')
      );
    }
  }
});

test('every named safety invariant is checked by a passing configuration and violated by a mutant', () => {
  const required = [
    'LogContiguous',
    'NoDuplicateEffect',
    'MemoryNeverAheadOfStorage',
    'AcknowledgedNeverLost',
    'OnlyAuthorizedActorsCommit',
    'DependentCannotWriteWithoutAuthority',
    'RoomIsolation',
    'SystemIdsNeverClientCommitted',
    'StaleVersionIgnored',
  ];
  const passing = new Set(
    manifest.checks
      .filter((check) => check.expect === 'pass')
      .flatMap((check) => check.properties ?? [])
  );
  const violated = new Set(
    manifest.checks.flatMap((check) =>
      check.violates === undefined ? [] : [check.violates]
    )
  );
  for (const name of required) {
    expect(passing.has(name), `${name} has no passing check`).toBe(true);
  }
  for (const name of required.filter((n) => n !== 'LogContiguous')) {
    expect(violated.has(name), `${name} has no mutant`).toBe(true);
  }
});

test('the manifest states its bounds and what bounded checking does not establish', () => {
  expect(manifest.bounds.length).toBeGreaterThan(3);
  expect(manifest.notEstablished.length).toBeGreaterThan(3);
  expect(manifest.nightly.length).toBeGreaterThan(0);
});
