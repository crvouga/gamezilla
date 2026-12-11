import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  field,
  items,
  text,
  texts,
} from '@pkgs/outbox-formal-harness-ts/formal-json';
import { TLA_DIR } from '@pkgs/outbox-formal-harness-ts/paths';
import { runTlc } from '@pkgs/outbox-formal-harness-ts/tlc';

const manifestJson: unknown = JSON.parse(
  readFileSync(join(TLA_DIR, 'manifest.json'), 'utf8')
);

const VIOLATING_KINDS = new Set(['mutant', 'finding', 'reliance', 'guard']);
const PASSING_KINDS = new Set(['safety', 'liveness', 'redundant']);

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

function entries(section: string): readonly (readonly [string, unknown])[] {
  const value = field(manifestJson, section);
  if (typeof value !== 'object' || value === null) {
    throw new Error(`${section} must be an object`);
  }
  return Object.entries(value);
}

function described(section: string): ReadonlySet<string> {
  const value = entries(section);
  for (const [config, why] of value) {
    expect(text(why, `${section}.${config}`).length, config).toBeGreaterThan(
      60
    );
  }
  return new Set(value.map(([config]) => config));
}

const DELIVERY_SAFETY = [
  'AtMostOnce',
  'StaleHolderNeverCompletes',
  'StaleHolderNeverWrites',
  'NoLeaseStolen',
  'RunsOnlyWhenDue',
  'PostCommitOnce',
  'ProcessedOnlyByHandler',
];
const ROUND_SAFETY = [
  'WatermarkSound',
  'RoundsExclusive',
  'RecurringOncePerSlot',
];
const GUARDED = [
  'AtMostOnce',
  'StaleHolderNeverCompletes',
  'StaleHolderNeverWrites',
  'NoLeaseStolen',
  'RunsOnlyWhenDue',
  'AllDelivered',
  'WatermarkSound',
  'RoundsExclusive',
  'RecurringOncePerSlot',
  'AllMaterialized',
];

function expectEveryPropertyCovered(): void {
  const passing = new Set(
    checks
      .filter((check) => check.kind === 'safety' || check.kind === 'liveness')
      .flatMap((check) => check.properties)
  );
  for (const name of [
    ...DELIVERY_SAFETY,
    ...ROUND_SAFETY,
    'AllDelivered',
    'AllMaterialized',
  ]) {
    expect(passing.has(name), `${name} has no passing check`).toBe(true);
  }
  const mutated = new Set(
    checks
      .filter((check) => check.kind === 'mutant')
      .map((check) => check.violates)
  );
  for (const name of GUARDED) {
    expect(mutated.has(name), `${name} has no mutant`).toBe(true);
  }
}

function expectEveryViolationExplained(): void {
  for (const check of checks) {
    expect(
      VIOLATING_KINDS.has(check.kind) || PASSING_KINDS.has(check.kind),
      check.id
    ).toBe(true);
    expect(VIOLATING_KINDS.has(check.kind), check.id).toBe(
      check.expectation === 'violation'
    );
  }
  const explained = [
    ...described('mutants'),
    ...described('findings'),
    ...described('reliance'),
  ];
  expect(explained.sort()).toEqual(
    checks
      .filter((check) => ['mutant', 'finding', 'reliance'].includes(check.kind))
      .map((check) => check.config)
      .sort()
  );
  expect(texts(field(manifestJson, 'bounds'), 'bounds').length).toBeGreaterThan(
    3
  );
  expect(
    texts(field(manifestJson, 'notEstablished'), 'notEstablished').length
  ).toBeGreaterThan(3);
}

describe('TLA+ models of outbox delivery and drain rounds', () => {
  test('every configuration is listed once and every listed one exists', () => {
    const onDisk = readdirSync(TLA_DIR)
      .filter((name) => name.endsWith('.cfg'))
      .sort();
    expect(checks.map((check) => check.config).sort()).toEqual(onDisk);
    const modules = entries('modules').map(([name]) => name);
    for (const check of checks) {
      expect(modules, check.id).toContain(check.module);
      expect(
        check.config.startsWith(check.module.replace(/\.tla$/, '-')),
        check.id
      ).toBe(true);
    }
  });

  test('each property passes somewhere, each guard has a counterexample, and every violation is explained', () => {
    expectEveryPropertyCovered();
    expectEveryViolationExplained();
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
