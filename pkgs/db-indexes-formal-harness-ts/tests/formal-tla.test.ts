import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  field,
  items,
  text,
  texts,
} from '@pkgs/db-indexes-formal-harness-ts/formal-json';
import { TLA_DIR } from '@pkgs/db-indexes-formal-harness-ts/paths';
import { runTlc } from '@pkgs/db-indexes-formal-harness-ts/tlc';

const manifestJson: unknown = JSON.parse(
  readFileSync(join(TLA_DIR, 'manifest.json'), 'utf8')
);

const checks = items(field(manifestJson, 'checks'), 'checks').map((entry) => {
  const expectation = text(field(entry, 'expect'), 'expect');
  return {
    id: text(field(entry, 'id'), 'id'),
    config: text(field(entry, 'config'), 'config'),
    kind: text(field(entry, 'kind'), 'kind'),
    expectation,
    properties:
      expectation === 'pass'
        ? texts(field(entry, 'properties'), 'properties')
        : [],
    violates:
      expectation === 'violation'
        ? text(field(entry, 'violates'), 'violates')
        : '',
    violationMessage:
      expectation === 'violation'
        ? text(field(entry, 'violationMessage'), 'violationMessage')
        : '',
  };
});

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

  for (const check of checks) {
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
