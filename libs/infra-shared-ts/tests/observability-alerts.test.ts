import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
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
const README = join(
  import.meta.dirname,
  '../../observability-server-ts/README.md'
);
const RUNBOOK = join(import.meta.dirname, '../../../docs/SLO_RUNBOOK.md');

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

function anchors(markdown: string): Set<string> {
  return new Set(
    [...markdown.matchAll(/^#+ (.+)$/gm)].map((m) =>
      (m[1] ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9 -]/g, '')
        .replaceAll(' ', '-')
    )
  );
}

test('every alert names its owner, severity and a runbook section that exists', () => {
  const alerts = renderedAlerts('example');
  const sections = anchors(readFileSync(README, 'utf8'));
  const runbook = anchors(readFileSync(RUNBOOK, 'utf8'));
  for (const alert of Object.values(alerts)) {
    expect(alert.owner.length).toBeGreaterThan(0);
    expect(['warning', 'critical']).toContain(alert.severity);
    expect(alert.summary.length).toBeGreaterThan(0);
    const [page, anchor] = alert.runbook_url.split('#');
    expect(page).toStartWith(
      `https://github.com/${PRODUCT.external.sourceRepository}/blob/main/`
    );
    if (page?.endsWith('libs/observability-server-ts/README.md'))
      expect(sections).toContain(anchor ?? '');
    else expect(page).toEndWith('docs/SLO_RUNBOOK.md');
    if (page?.endsWith('docs/SLO_RUNBOOK.md'))
      expect(runbook).toContain(anchor ?? '');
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
