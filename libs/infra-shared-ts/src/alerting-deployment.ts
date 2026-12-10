import type { PlanJson } from './plan-policy';
import type { PlanOptions, Stack, TofuPaths } from './tofu-command';
import { planArgs, tofuCredentialEnvironment } from './tofu-command';

const TARGET = { stack: 'bootstrap' as const, env: null };
const CREDENTIALS = [
  'grafana_cloud_access_policy.alerting_management',
  'grafana_cloud_access_policy_token.alerting_management',
  'grafana_cloud_access_policy.synthetic_monitoring',
  'grafana_cloud_access_policy_token.synthetic_monitoring',
  'grafana_synthetic_monitoring_installation.this',
] as const;
const ACCOUNTS = [
  'grafana_cloud_stack_service_account.alerting',
  'grafana_cloud_stack_service_account_token.alerting',
  'grafana_cloud_stack_service_account.alerting_provisioner',
  'grafana_cloud_stack_service_account_token.alerting_provisioner',
] as const;
const ROUTING = ['github_repository_webhook.ci_alerts'] as const;
const RESOURCES = [...ROUTING, ...CREDENTIALS, ...ACCOUNTS] as const;
const MODULES = [
  'module.alert_routing',
  'module.synthetic_monitoring',
] as const;

export const ALERTING_STAGES = [
  { name: 'credentials', addresses: [...CREDENTIALS] },
  {
    name: 'accounts and probes',
    addresses: [...CREDENTIALS, ...ACCOUNTS, 'module.synthetic_monitoring'],
  },
  { name: 'routing', addresses: [...RESOURCES, ...MODULES] },
] as const satisfies readonly {
  readonly name: string;
  readonly addresses: readonly string[];
}[];

export type AlertingStage = (typeof ALERTING_STAGES)[number];

export const ALERTING_SCOPE: AlertingStage = ALERTING_STAGES[2];

export function validateAlertingDeployment(
  command: string,
  stack: Stack
): void {
  if (stack !== 'bootstrap' || !['plan', 'apply', 'drift'].includes(command))
    throw new Error('--alerting requires plan/apply/drift --stack bootstrap');
}

export function alertingDeploymentPlanArgs(
  paths: TofuPaths,
  options?: PlanOptions,
  stage: AlertingStage = ALERTING_SCOPE
): readonly string[] {
  return [
    ...planArgs(paths, TARGET, options),
    ...stage.addresses.map((address) => `-target=${address}`),
  ];
}

export function alertingDeploymentEnvironment(
  secrets: Readonly<Record<string, string | undefined>>,
  paths: TofuPaths
) {
  return tofuCredentialEnvironment(secrets, paths, TARGET, {
    TF_VAR_state_passphrase: 'TOFU_STATE_PASSPHRASE',
    AWS_ACCESS_KEY_ID: 'TOFU_STATE_ACCESS_KEY_ID',
    AWS_SECRET_ACCESS_KEY: 'TOFU_STATE_SECRET_ACCESS_KEY',
    GRAFANA_CLOUD_ACCESS_POLICY_TOKEN: 'GRAFANA_CLOUD_API_TOKEN',
    GITHUB_TOKEN: 'GITHUB_ADMIN_TOKEN',
  });
}

function inScope(address: string): boolean {
  return (
    RESOURCES.some(
      (target) => address === target || address.startsWith(`${target}[`)
    ) ||
    MODULES.some(
      (target) =>
        address.startsWith(`${target}.`) || address.startsWith(`${target}[`)
    )
  );
}

const RETIRED = new Set(
  [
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
  ]
    .map((name) => `module.alert_routing[0].${name}`)
    .concat(
      ['api-ready', 'app-shell', 'broker'].map(
        (name) =>
          `module.synthetic_monitoring.grafana_synthetic_monitoring_check.http["dev-${name}"]`
      )
    )
);

type PlannedResource = NonNullable<PlanJson['resource_changes']>[number];

function isPermittedChange(resource: PlannedResource): boolean {
  const actions = resource.change.actions;
  if (actions.length !== 1) return false;
  const [action] = actions;
  if (action === 'no-op') return true;
  if (action === 'delete') return RETIRED.has(resource.address);
  return (
    inScope(resource.address) && ['create', 'update'].includes(action ?? '')
  );
}

function denialOf(resource: PlannedResource): readonly string[] {
  if (resource.mode !== 'managed' || isPermittedChange(resource)) return [];
  return [
    `${resource.address}: alerting permits scoped creation, in-place updates and retirement of obsolete delivery resources and probes`,
  ];
}

export function alertingDeploymentDenials(plan: PlanJson): readonly string[] {
  return (plan.resource_changes ?? []).flatMap(denialOf);
}
