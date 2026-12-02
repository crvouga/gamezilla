import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildCoverage,
  parseCoverageSource,
  readCoverageSource,
} from './p10-coverage';
import { P10_BURN_DOWN_RULES, P10_EXCEPTIONS } from './p10-policy';
import { P10_RULE_IDS, P10_RULES } from './p10-rules';

const ROOT = join(import.meta.dir, '../../..');
const source = readCoverageSource();

test('the inventory covers each of the ten rules with a mechanism', () => {
  expect(
    Object.keys(source.rules).sort((a, b) => Number(a) - Number(b))
  ).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  for (const entry of Object.values(source.rules))
    expect(entry.mechanisms.length).toBeGreaterThan(0);
});

test('every analyzer rule is named by the inventory of the rule it implements', () => {
  for (const rule of P10_RULES) {
    const named = source.rules[String(rule.rule)]?.mechanisms ?? [];
    expect(
      named.some(
        (mechanism) => 'analyzer' in mechanism && mechanism.analyzer === rule.id
      )
    ).toBe(true);
  }
});

test('an inventory entry never names an analyzer rule that does not exist', () => {
  for (const entry of Object.values(source.rules))
    for (const mechanism of entry.mechanisms)
      if ('analyzer' in mechanism)
        expect(P10_RULE_IDS.some((id) => id === mechanism.analyzer)).toBe(true);
});

test('mechanisms that are not analyzer rules name a file that exists', () => {
  for (const entry of Object.values(source.rules))
    for (const mechanism of entry.mechanisms)
      if ('existing' in mechanism) {
        expect(existsSync(join(ROOT, mechanism.existing))).toBe(true);
        expect(mechanism.check.length).toBeGreaterThan(10);
      }
});

test('every remaining limitation has a unique id, a description and a next step', () => {
  const ids = Object.values(source.rules).flatMap((entry) =>
    entry.gaps.map((gap) => gap.id)
  );
  expect(new Set(ids).size).toBe(ids.length);
  for (const entry of Object.values(source.rules))
    for (const gap of entry.gaps) {
      expect(gap.id).toMatch(/^GAP-\d+-[A-Z-]+$/);
      expect(gap.description.length).toBeGreaterThan(30);
      expect(gap.next.length).toBeGreaterThan(20);
    }
});

test('the report states each analyzer rule as enforced or burn-down with its assurance', () => {
  const report = buildCoverage(source);
  expect(report.analyzerRules.map((rule) => rule.id)).toEqual([
    ...P10_RULE_IDS,
  ]);
  for (const rule of report.analyzerRules) {
    expect(['proof', 'approximation']).toContain(rule.assurance);
    expect(rule.status).toBe(
      P10_BURN_DOWN_RULES.some((id) => id === rule.id)
        ? 'burn-down'
        : 'enforced'
    );
  }
});

test('burn-down rules are real rules and exceptions name enforced rules with a reason', () => {
  for (const id of P10_BURN_DOWN_RULES)
    expect(P10_RULE_IDS.some((known) => known === id)).toBe(true);
  for (const entry of P10_EXCEPTIONS) {
    expect(P10_BURN_DOWN_RULES.some((id) => id === entry.rule)).toBe(false);
    expect(entry.reason.length).toBeGreaterThan(20);
    expect(entry.count).toBeGreaterThan(0);
    expect(existsSync(join(ROOT, entry.path))).toBe(true);
  }
});

test('a malformed inventory is refused instead of trusted', () => {
  expect(() => parseCoverageSource({})).toThrow();
  expect(() =>
    parseCoverageSource({ schemaVersion: 1, rules: { '1': {} } })
  ).toThrow();
  expect(() =>
    parseCoverageSource({
      schemaVersion: 1,
      rules: { '1': { title: 'x', mechanisms: [{ nope: 1 }], gaps: [] } },
    })
  ).toThrow();
});

test('the analyzer catalog and its identifier list stay in step', () => {
  expect(P10_RULES.map((rule) => rule.id)).toEqual([...P10_RULE_IDS]);
});
