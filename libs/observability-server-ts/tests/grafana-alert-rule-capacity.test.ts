import { expect, test } from 'bun:test';
import { generateAlertRules } from '@libs/observability-server-ts/slo-alert-rules';
import { objectiveFiles } from './specs';

// regression: grafana-alert-rule-quota-exhaustion
test('both environments fit Grafana alert-rule capacity with every objective installed', () => {
  const docs = objectiveFiles().map((file) => file.doc);
  const rules = generateAlertRules(docs).groups.flatMap((group) => group.rules);
  const development = rules.filter((rule) => !rule.production_only).length;
  const production = rules.length;
  expect(development + production).toBeLessThanOrEqual(1000);
});
