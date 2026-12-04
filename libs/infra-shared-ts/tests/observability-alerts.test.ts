import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { z } from 'zod';

const Rule = z.looseObject({
  key: z.string(),
  expr: z.string(),
  owner: z.string(),
  severity: z.string(),
  summary: z.string(),
  runbook_url: z.string(),
});

type Rule = z.infer<typeof Rule>;

const AlertArtifact = z.object({
  groups: z.array(z.object({ rules: z.array(Rule) })),
});

const MODULE = join(import.meta.dirname, '../tofu/modules/observability-views');
const REPO_ROOT = join(import.meta.dirname, '../../..');

function renderedAlerts(environment: string): Record<string, Rule> {
  const artifact = AlertArtifact.parse(
    JSON.parse(readFileSync(join(MODULE, 'alert-rules.generated.json'), 'utf8'))
  );
  return Object.fromEntries(
    artifact.groups
      .flatMap((group) => group.rules)
      .map((rule) => [
        rule.key,
        { ...rule, expr: rule.expr.replaceAll('__ENVIRONMENT__', environment) },
      ])
  );
}

test('every alert names its owner, severity and an existing repository source file', () => {
  const alerts = renderedAlerts('example');
  const prefix = `https://github.com/${PRODUCT.external.sourceRepository}/blob/main/`;
  for (const alert of Object.values(alerts)) {
    expect(alert.owner.length).toBeGreaterThan(0);
    expect(['warning', 'critical']).toContain(alert.severity);
    expect(alert.summary.length).toBeGreaterThan(0);
    const [page] = alert.runbook_url.split('#');
    expect(page).toStartWith(prefix);
    const rel = (page ?? '').slice(prefix.length);
    expect(existsSync(join(REPO_ROOT, rel)), rel).toBe(true);
  }
});

test('parked deliveries, a failing drain and refused billing callbacks each raise one alert per environment', () => {
  const alerts = renderedAlerts('example');
  const expectations = {
    'outbox-exhausted': ['outbox_deliveries_exhausted_total', '[1h]', '> 0'],
    'outbox-drain-failing': [
      'outbox_drain_runs_total',
      'app_outcome="failure"',
      '[15m]',
      '>= 3',
    ],
    'billing-callbacks-refused': [
      'billing_callbacks_total',
      'app_outcome=~"unverified|failed"',
      '[1h]',
      '>= 3',
    ],
  };
  for (const [key, fragments] of Object.entries(expectations)) {
    const expr = alerts[key]?.expr ?? '';
    for (const fragment of fragments) expect(expr).toContain(fragment);
    expect(expr).toContain('deployment_environment_name="example"');
    expect(expr).not.toContain('target_info');
    expect(expr).toContain('unless min_over_time(');
    expect(expr).not.toMatch(/\bby\s*\(/);
    expect(expr.split('(').length).toBe(expr.split(')').length);
  }
});
