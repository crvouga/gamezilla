import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { field, texts } from '@pkgs/db-indexes-formal-harness-ts/formal-json';
import { TLA_DIR } from '@pkgs/db-indexes-formal-harness-ts/paths';
import {
  TLA_CHECKS,
  TLA_MANIFEST,
} from '@pkgs/db-indexes-formal-harness-ts/tla-checks';
import { runTlc } from '@pkgs/db-indexes-formal-harness-ts/tlc';

const manifestJson = TLA_MANIFEST;
const checks = TLA_CHECKS;

const SAFETY = [
  'ForeignUntouched',
  'RetireOnlyWhenQuiet',
  'CoverDropKeepsCoverer',
  'WantedNeverDropped',
  'OnlyWantedBuilt',
  'RepairNeverInterruptsBuild',
  'NoDuplicateBuild',
  'BuildsBounded',
];

describe('TLA+ model of index reconciliation', () => {
  test('every configuration is listed and every listed one exists', () => {
    const onDisk = readdirSync(TLA_DIR)
      .filter((name) => name.endsWith('.cfg'))
      .sort();
    expect(checks.map((check) => check.config).sort()).toEqual(onDisk);
  });

  test('each safety property passes, liveness holds, and each guard has a mutant that breaks it', () => {
    const passing = new Set(
      checks
        .filter((check) => check.expectation === 'pass')
        .flatMap((check) => check.properties)
    );
    for (const name of [...SAFETY, 'Converges']) {
      expect(passing.has(name), `${name} has no passing check`).toBe(true);
    }
    const violated = new Set(checks.map((check) => check.violates));
    for (const name of [
      'RetireOnlyWhenQuiet',
      'ForeignUntouched',
      'CoverDropKeepsCoverer',
      'RepairNeverInterruptsBuild',
      'NoDuplicateBuild',
      'Converges',
    ]) {
      expect(violated.has(name), `${name} has no mutant`).toBe(true);
    }
    for (const check of checks) {
      expect(check.kind === 'mutant', check.id).toBe(
        check.expectation === 'violation'
      );
    }
    expect(
      texts(field(manifestJson, 'bounds'), 'bounds').length
    ).toBeGreaterThan(3);
    expect(
      texts(field(manifestJson, 'notEstablished'), 'notEstablished').length
    ).toBeGreaterThan(3);
  });

  for (const check of checks.filter((entry) => !entry.nightly)) {
    test(`${check.id} ${check.config} ${check.expectation === 'pass' ? 'passes' : `violates ${check.violates}`}`, () => {
      const result = runTlc(check.config);
      if ('error' in result) throw new Error(result.error);
      const tail = result.output.slice(-2000);
      if (check.expectation === 'pass') {
        expect(result.status, tail).toBe(0);
        expect(result.output, tail).toContain(
          'Model checking completed. No error has been found.'
        );
        expect(result.distinctStates ?? 0, tail).toBeGreaterThan(1000);
        return;
      }
      expect(result.status, tail).not.toBe(0);
      expect(result.output, tail).toContain(check.violationMessage);
    }, 300_000);
  }
});

describe('TLA+ checks split between pull requests and nightly', () => {
  test('every pull-request check stays small enough to finish well inside the CI budget', () => {
    const nightly = checks
      .filter((check) => check.nightly)
      .map((c) => c.config);
    expect(nightly.sort()).toEqual([
      'liveness-deploys.cfg',
      'safe-deploys.cfg',
      'safe-wide.cfg',
    ]);
    const pr = new Set(
      checks
        .filter((check) => !check.nightly && check.expectation === 'pass')
        .flatMap((check) => check.properties)
    );
    for (const name of [...SAFETY, 'Converges'])
      expect(pr.has(name)).toBe(true);
  });
});
