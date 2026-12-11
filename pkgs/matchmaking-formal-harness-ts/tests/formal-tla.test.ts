import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import {
  field,
  items,
  readFormalManifest,
  text,
  texts,
} from '@pkgs/matchmaking-formal-harness-ts/formal-json';
import { TLA_DIR } from '@pkgs/matchmaking-formal-harness-ts/paths';
import { runTlc } from '@pkgs/matchmaking-formal-harness-ts/tlc';

const manifestJson = readFormalManifest('tla');

const checks = items(field(manifestJson, 'checks'), 'checks').map((entry) => {
  const expectation = text(field(entry, 'expect'), 'expect');
  return {
    id: text(field(entry, 'id'), 'id'),
    module: text(field(entry, 'module'), 'module'),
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
  'TypeOK',
  'NoTwoGames',
  'NoSearchTwice',
  'LeftNeverMatched',
  'MatchAtomic',
  'MatchesCompatible',
  'AvailabilityTracksGames',
  'FormationNeverThrows',
  'ListedWhileWaiting',
];

const GUARDED = [
  'NoTwoGames',
  'LeftNeverMatched',
  'MatchAtomic',
  'MatchesCompatible',
  'AvailabilityTracksGames',
  'FormationNeverThrows',
  'ListedWhileWaiting',
  'CompatibleEventuallyMatched',
];

function expectCoverage(): void {
  const passing = new Set(
    checks
      .filter((check) => check.expectation === 'pass')
      .flatMap((check) => check.properties)
  );
  for (const name of [...SAFETY, 'CompatibleEventuallyMatched']) {
    expect(passing.has(name), `${name} has no passing check`).toBe(true);
  }
  const violated = new Set(checks.map((check) => check.violates));
  for (const name of GUARDED) {
    expect(violated.has(name), `${name} has no mutant`).toBe(true);
  }
  const mutants = field(manifestJson, 'mutants');
  const described =
    typeof mutants === 'object' && mutants !== null
      ? Object.keys(mutants).sort()
      : [];
  expect(described).toEqual(
    checks
      .filter((check) => check.kind === 'mutant')
      .map((check) => check.config)
      .sort()
  );
  for (const check of checks) {
    expect(check.kind === 'mutant', check.id).toBe(
      check.expectation === 'violation'
    );
  }
  expect(texts(field(manifestJson, 'bounds'), 'bounds').length).toBeGreaterThan(
    3
  );
  expect(
    texts(field(manifestJson, 'notEstablished'), 'notEstablished').length
  ).toBeGreaterThan(3);
}

describe('TLA+ model of concurrent matchmaking', () => {
  test('every configuration is listed and every listed one exists', () => {
    const onDisk = readdirSync(TLA_DIR)
      .filter((name) => name.endsWith('.cfg'))
      .sort();
    expect(checks.map((check) => check.config).sort()).toEqual(onDisk);
    const modules = new Set(
      readdirSync(TLA_DIR).filter((name) => name.endsWith('.tla'))
    );
    for (const check of checks) {
      expect(modules.has(check.module), check.id).toBe(true);
    }
  });

  test('each safety property passes, liveness holds, and each guard has a mutant that breaks it', () => {
    expectCoverage();
  });

  for (const check of checks) {
    test(`${check.id} ${check.config} ${check.expectation === 'pass' ? 'passes' : `violates ${check.violates}`}`, () => {
      const result = runTlc(check.module, check.config);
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
