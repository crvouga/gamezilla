import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@libs/billing-harness-ts/present-value';
import { RECONCILIATION_TLA_DIR } from '@libs/billing-harness-ts/reconciliation-tlc';
import { manifest, pullRequestRun } from './reconciliation-runs';

const spec = readFileSync(
  join(RECONCILIATION_TLA_DIR, 'reconciliation.tla'),
  'utf8'
);

test('every pull-request TLC configuration passes or fails exactly as the manifest says', async () => {
  for (const check of manifest.checks) {
    const result = await pullRequestRun(check.config);
    expect('error' in result ? result.error : '', check.id).toBe('');
    if ('error' in result) throw new Error(`${check.id}: ${result.error}`);
    const run = result;
    if (check.expect === 'pass') {
      expect(run.exitCode, `${check.id}\n${run.output.slice(-1500)}`).toBe(0);
      expect(run.output, check.id).toContain(
        'Model checking completed. No error has been found.'
      );
      expect(run.distinctStates ?? 0, check.id).toBeGreaterThan(1000);
    } else {
      expect(run.exitCode, `${check.id} must be violated`).not.toBe(0);
      expect(run.output, check.id).toContain(check.violationMessage ?? '');
    }
  }
}, 115_000);

test('the manifest covers safety, liveness and mutants, and every mutant names the property it breaks', () => {
  const kinds = new Set(manifest.checks.map((check) => check.kind));
  expect([...kinds].sort()).toEqual(['liveness', 'mutant', 'safety']);
  for (const check of [...manifest.checks, ...manifest.nightly]) {
    expect(existsSync(join(RECONCILIATION_TLA_DIR, check.config))).toBe(true);
    expect(check.expect === 'violation').toBe(check.kind === 'mutant');
    if (check.kind === 'mutant') {
      expect(check.violates).toBeDefined();
      expect(check.violationMessage).toBeDefined();
      expect(check.properties).toEqual([
        present(check.violates, 'check.violates'),
      ]);
    }
  }
});

test('every property the manifest names is defined by the model and listed in its configuration', () => {
  for (const check of [...manifest.checks, ...manifest.nightly]) {
    const config = readFileSync(
      join(RECONCILIATION_TLA_DIR, check.config),
      'utf8'
    );
    for (const property of check.properties) {
      expect(spec, property).toContain(`\n${property} ==`);
      expect(config, `${check.config} ${property}`).toMatch(
        new RegExp(`^(?:INVARIANT|PROPERTY) ${property}$`, 'm')
      );
    }
  }
});

test('notifications off is checked on its own, and both notification settings refine the notification-free machine', () => {
  const liveness = manifest.checks.filter((check) => check.kind === 'liveness');
  const settings = liveness.map(
    (check) =>
      /CONSTANT Notifications = (TRUE|FALSE)/.exec(
        readFileSync(join(RECONCILIATION_TLA_DIR, check.config), 'utf8')
      )?.[1]
  );
  expect(settings.sort()).toEqual(['FALSE', 'TRUE']);
  for (const check of liveness) {
    expect(check.properties).toContain('ConvergesEventually');
    expect(check.properties).toContain('AuthorityOnly');
  }
});

test('the five required mutants are rejected on every pull request', () => {
  const mutants = manifest.checks
    .filter((check) => check.role === 'mutant')
    .map((check) => check.id);
  expect(mutants).toEqual(
    expect.arrayContaining([
      'mutant-notify-installs',
      'mutant-cursor-first',
      'mutant-volatile-obligation',
      'mutant-no-fence',
      'mutant-no-fairness',
    ])
  );
});
