import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALERTING_SCOPE,
  ALERTING_STAGES,
  alertingDeploymentDenials,
  alertingDeploymentEnvironment,
  alertingDeploymentPlanArgs,
  validateAlertingDeployment,
} from '@libs/infra-shared-ts/alerting-deployment';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const paths = { tofuDir: '/tofu', cacheDir: '/cache' };
const mobileRule =
  'module.alert_routing[0].grafana_oncall_user_notification_rule.mobile';

function plan(address: string, actions: readonly string[]): PlanJson {
  return {
    resource_changes: [
      {
        address,
        mode: 'managed',
        type: 'grafana_oncall_user_notification_rule',
        change: { actions },
      },
    ],
  };
}

test('alert deployment uses Grafana, webhook administration and encrypted state', () => {
  const { env, missing } = alertingDeploymentEnvironment(
    {
      GRAFANA_CLOUD_API_TOKEN: 'grafana',
      TOFU_STATE_PASSPHRASE: 'pass',
      TOFU_STATE_ACCESS_KEY_ID: 'state',
      TOFU_STATE_SECRET_ACCESS_KEY: 'secret',
      GITHUB_ADMIN_TOKEN: 'admin',
    },
    paths
  );
  expect(missing).toEqual([]);
  expect(env['GRAFANA_CLOUD_ACCESS_POLICY_TOKEN']).toBe('grafana');
  expect(env['GITHUB_TOKEN']).toBe('admin');
  expect(env['TF_VAR_aws_access_key_id']).toBeUndefined();
  expect(alertingDeploymentEnvironment({}, paths).missing).toHaveLength(5);
  expect(alertingDeploymentPlanArgs(paths)).toContain(
    '-target=module.alert_routing'
  );
  expect(alertingDeploymentPlanArgs(paths)).toContain(
    '-target=module.synthetic_monitoring'
  );
  expect(alertingDeploymentPlanArgs(paths)).toContain(
    '-target=github_repository_webhook.ci_alerts'
  );
  expect(
    alertingDeploymentDenials(
      plan('github_repository_webhook.ci_alerts[0]', ['create'])
    )
  ).toEqual([]);
});

test('the optional GitHub dispatch token reaches OpenTofu only when set and is never required', () => {
  const required = {
    GRAFANA_CLOUD_API_TOKEN: 'grafana',
    TOFU_STATE_PASSPHRASE: 'pass',
    TOFU_STATE_ACCESS_KEY_ID: 'state',
    TOFU_STATE_SECRET_ACCESS_KEY: 'secret',
    GITHUB_ADMIN_TOKEN: 'admin',
  };
  const without = alertingDeploymentEnvironment(required, paths);
  expect(without.missing).toEqual([]);
  expect(Object.keys(without.env)).not.toContain('TF_VAR_alert_dispatch_token');
  const blank = alertingDeploymentEnvironment(
    { ...required, GITHUB_DISPATCH_TOKEN: '  ' },
    paths
  );
  expect(blank.missing).toEqual([]);
  expect(Object.keys(blank.env)).not.toContain('TF_VAR_alert_dispatch_token');
  const withToken = alertingDeploymentEnvironment(
    { ...required, GITHUB_DISPATCH_TOKEN: ' dispatch ' },
    paths
  );
  expect(withToken.missing).toEqual([]);
  expect(withToken.env['TF_VAR_alert_dispatch_token']).toBe('dispatch');
});

test('alerting covers the GitHub dispatch contact point and policy without letting a missing token delete it', () => {
  const contact = 'module.alert_routing[0].grafana_contact_point.github[0]';
  const policy = 'module.alert_routing[0].grafana_notification_policy.this';
  expect(alertingDeploymentPlanArgs(paths)).toContain(
    '-target=module.alert_routing'
  );
  for (const address of [contact, policy]) {
    for (const actions of [['create'], ['update'], ['no-op']])
      expect(alertingDeploymentDenials(plan(address, actions))).toEqual([]);
    expect(alertingDeploymentDenials(plan(address, ['delete']))).toHaveLength(
      1
    );
  }
});

test('alerting cannot change unrelated dependencies or destroy notification configuration', () => {
  for (const address of [
    'module.trace_stack.grafana_cloud_stack.this',
    'module.alert_routing_other.grafana_contact_point.this',
    'grafana_cloud_stack_service_account.alerting_other',
    'module.repository.github_repository.this',
  ]) {
    expect(alertingDeploymentDenials(plan(address, ['update']))).toHaveLength(
      1
    );
    expect(alertingDeploymentDenials(plan(address, ['no-op']))).toEqual([]);
  }
  for (const actions of [['create'], ['update'], ['no-op']])
    expect(alertingDeploymentDenials(plan(mobileRule, actions))).toEqual([]);
  for (const command of ['apply', 'plan', 'drift'])
    expect(() =>
      validateAlertingDeployment(command, 'bootstrap')
    ).not.toThrow();
  expect(() => validateAlertingDeployment('destroy', 'bootstrap')).toThrow();
  expect(() => validateAlertingDeployment('apply', 'foundation')).toThrow();
});

test('every destructive action is rejected even when accompanied by an allowed action', () => {
  assertProperty(
    'alert delivery cannot destroy infrastructure',
    fc.property(
      fc
        .string()
        .filter((address) => !address.startsWith('module.alert_routing[0].')),
      fc.array(fc.constantFrom('create', 'update', 'no-op'), { maxLength: 4 }),
      fc.constantFrom('delete', 'forget'),
      (address, other, destructive) => {
        expect(
          alertingDeploymentDenials(plan(address, [destructive, ...other]))
        ).toHaveLength(1);
        expect(
          alertingDeploymentDenials(plan(address, [...other, destructive]))
        ).toHaveLength(1);
      }
    )
  );
});

test('alerting management credentials are planned and permitted without widening the deployment scope', () => {
  for (const address of [
    'grafana_cloud_access_policy.alerting_management',
    'grafana_cloud_access_policy_token.alerting_management',
  ]) {
    expect(alertingDeploymentPlanArgs(paths)).toContain(`-target=${address}`);
    expect(alertingDeploymentDenials(plan(address, ['create']))).toEqual([]);
    expect(alertingDeploymentDenials(plan(address, ['delete']))).toHaveLength(
      1
    );
    expect(
      alertingDeploymentDenials(plan(`${address}_other`, ['create']))
    ).toHaveLength(1);
  }
});

test('provisioner creation is allowed while replacing either credential remains forbidden', () => {
  for (const kind of [
    'grafana_cloud_stack_service_account',
    'grafana_cloud_stack_service_account_token',
  ]) {
    const provisioner = `${kind}.alerting_provisioner`;
    expect(alertingDeploymentPlanArgs(paths)).toContain(
      `-target=${provisioner}`
    );
    expect(
      alertingDeploymentDenials(plan(`${provisioner}[0]`, ['create']))
    ).toEqual([]);
    for (const address of [`${kind}.alerting[0]`, `${provisioner}[0]`]) {
      expect(
        alertingDeploymentDenials(plan(address, ['delete', 'create']))
      ).toHaveLength(1);
    }
  }
});

test('only named obsolete delivery resources can be retired, never replaced', () => {
  const retired = [
    ...['page', 'push', 'ci'].map((name) => `grafana_oncall_route.${name}`),
    ...['page', 'push'].flatMap((name) => [
      `grafana_oncall_escalation.${name}`,
      `grafana_oncall_escalation_chain.${name}`,
    ]),
    ...[
      'mobile',
      'mobile_wait',
      'important_mobile',
      'important_wait',
      'important_repeat',
    ].map((name) => `grafana_oncall_user_notification_rule.${name}`),
  ];
  for (const name of retired) {
    const address = `module.alert_routing[0].${name}`;
    expect(alertingDeploymentDenials(plan(address, ['delete']))).toEqual([]);
    for (const actions of [
      ['delete', 'create'],
      ['create', 'delete'],
      ['forget'],
    ])
      expect(alertingDeploymentDenials(plan(address, actions))).toHaveLength(1);
    expect(
      alertingDeploymentDenials(plan(`${address}_other`, ['delete']))
    ).toHaveLength(1);
  }
  for (const name of [
    'grafana_oncall_integration.alerts',
    'grafana_oncall_integration.ci',
    'grafana_contact_point.irm',
    'grafana_notification_policy.this',
  ])
    expect(
      alertingDeploymentDenials(
        plan(`module.alert_routing[0].${name}`, ['delete'])
      )
    ).toHaveLength(1);
});

const ADOPTION = readFileSync(
  join(import.meta.dir, '../tofu/stacks/bootstrap/grafana-adoption.tf'),
  'utf8'
);

function stageOf(address: string): number {
  return ALERTING_STAGES.findIndex((stage) =>
    stage.addresses.some(
      (target) =>
        address === target ||
        address.startsWith(`${target}[`) ||
        address.startsWith(`${target}.`)
    )
  );
}

function lookupReads(lookup: string): string {
  const block = ADOPTION.slice(ADOPTION.indexOf(`data "http" "${lookup}"`));
  const credential =
    /Authorization\s*=\s*"?(?:Bearer \$\{)?([a-z_.[\]0-9]+)/.exec(block);
  return credential?.[1] ?? '';
}

// regression: grafana-adoption-import-waits-on-new-token
test('each alerting stage adopts only what an earlier stage can read', () => {
  expect(ALERTING_STAGES.at(-1)).toBe(ALERTING_SCOPE);
  expect(alertingDeploymentPlanArgs(paths)).toEqual(
    alertingDeploymentPlanArgs(paths, undefined, ALERTING_SCOPE)
  );
  for (const [index, stage] of ALERTING_STAGES.entries())
    for (const address of ALERTING_STAGES[index - 1]?.addresses ?? [])
      expect(stage.addresses).toContain(address);
  for (const [lookup, adopts] of [
    ['kept_service_accounts', 'grafana_cloud_stack_service_account.alerting'],
    [
      'kept_checks',
      'module.synthetic_monitoring.grafana_synthetic_monitoring_check.http',
    ],
    [
      'kept_integrations',
      'module.alert_routing[0].grafana_oncall_integration.alerts',
    ],
  ] as const) {
    const credential = lookupReads(lookup).replace(
      /\.(token|key|sm_access_token)$/,
      ''
    );
    expect(credential).not.toBe('');
    expect(stageOf(credential)).toBeGreaterThanOrEqual(0);
    expect(stageOf(credential)).toBeLessThan(stageOf(adopts));
  }
  expect(ADOPTION).toContain('data "grafana_cloud_access_policies" "kept"');
  expect(stageOf('grafana_cloud_access_policy.alerting_management')).toBe(0);
});
