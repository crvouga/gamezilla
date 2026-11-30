import { inGrafanaScope } from './grafana-retirement';
import type { PlanJson } from './plan-policy';
import type { PlanOptions, Target, TofuPaths } from './tofu-command';
import { planArgs, stackDir, varFileArgs } from './tofu-command';

const ACCOUNT = 'grafana_cloud_stack_service_account.views';
const TOKEN = 'grafana_cloud_stack_service_account_token.views';
const VIEWS = 'module.observability_views[';
const MANAGEMENT =
  'module.observability.grafana_cloud_access_policy_token.management';

export type GrafanaRestorePass = 'account' | 'views';

export function grafanaRestoreEnv(
  env: Record<string, string>,
  pass: GrafanaRestorePass,
  adopt: readonly string[] = []
): Record<string, string> {
  if (pass === 'account') return { ...env, TF_VAR_grafana_restore: pass };
  return {
    ...env,
    TF_VAR_grafana_restore: pass,
    TF_VAR_grafana_adopt: JSON.stringify(adopt),
  };
}

export type GrafanaRestore = {
  readonly credential: boolean;
  readonly untaint: readonly string[];
  readonly account: boolean;
  readonly adopt: readonly string[];
};

export function grafanaRestore(scope: PlanJson): GrafanaRestore {
  const managed = (scope.resource_changes ?? []).filter(
    (resource) =>
      resource.mode === 'managed' && inGrafanaScope(resource.address)
  );
  const creates = (actions: readonly string[]) =>
    actions.length === 1 && actions[0] === 'create';
  return {
    credential: (scope.resource_changes ?? []).some(
      (resource) =>
        resource.mode === 'managed' &&
        resource.address === MANAGEMENT &&
        creates(resource.change.actions)
    ),
    untaint: managed
      .filter(
        (resource) =>
          resource.address.startsWith(VIEWS) &&
          resource.action_reason === 'replace_because_tainted'
      )
      .map((resource) => resource.address),
    account: managed.some(
      (resource) =>
        resource.address === `${ACCOUNT}[0]` && creates(resource.change.actions)
    ),
    adopt: managed
      .filter(
        (resource) =>
          resource.address.startsWith(VIEWS) && creates(resource.change.actions)
      )
      .map((resource) => resource.address),
  };
}

export function needsGrafanaRestore(restore: GrafanaRestore): boolean {
  return (
    restore.credential ||
    restore.untaint.length > 0 ||
    restore.account ||
    restore.adopt.length > 0
  );
}

export const UNTAINT_FLAGS = [
  '-allow-missing',
  '-lock',
  '-lock-timeout',
  '-var',
  '-var-file',
  '-ignore-remote-version',
  '-no-color',
] as const;

export function grafanaUntaintArgs(
  paths: TofuPaths,
  target: Target,
  address: string
): readonly string[] {
  if (target.stack !== 'foundation')
    throw new Error('Grafana restore requires the foundation stack');
  if (!address.startsWith(VIEWS))
    throw new Error(`Grafana restore untaints only views, not ${address}`);
  return [
    `-chdir=${stackDir(paths, target.stack)}`,
    'untaint',
    ...varFileArgs(paths, target),
    address,
  ];
}

export function grafanaRestoreCredentialArgs(
  paths: TofuPaths,
  target: Target,
  options?: PlanOptions
): readonly string[] {
  if (target.stack !== 'foundation')
    throw new Error('Grafana restore requires the foundation stack');
  return [...planArgs(paths, target, options), `-target=${MANAGEMENT}`];
}

export function grafanaRestoreCredentialDenials(
  plan: PlanJson
): readonly string[] {
  return (plan.resource_changes ?? []).flatMap((resource) => {
    if (resource.mode !== 'managed') return [];
    const actions = resource.change.actions;
    if (actions.every((action) => action === 'no-op' || action === 'update'))
      return [];
    if (
      resource.address === MANAGEMENT &&
      actions.length === 1 &&
      actions[0] === 'create'
    )
      return [];
    return [
      `${resource.address}: the Grafana restore credential pass permits only adopting the management policy and creating its token`,
    ];
  });
}

export function grafanaRestoreAccountArgs(
  paths: TofuPaths,
  target: Target,
  options?: PlanOptions
): readonly string[] {
  if (target.stack !== 'foundation')
    throw new Error('Grafana restore requires the foundation stack');
  return [
    ...planArgs(paths, target, options),
    '-target=data.http.kept_account',
    `-target=${ACCOUNT}`,
    `-target=${TOKEN}`,
  ];
}

export function grafanaRestoreAccountDenials(
  plan: PlanJson
): readonly string[] {
  return (plan.resource_changes ?? []).flatMap((resource) => {
    if (resource.mode !== 'managed') return [];
    const actions = resource.change.actions;
    if (actions.every((action) => action === 'no-op' || action === 'update'))
      return [];
    const creates = actions.length === 1 && actions[0] === 'create';
    if (creates && resource.address === `${ACCOUNT}[0]`) return [];
    if (creates && resource.address.startsWith(`${TOKEN}[`)) return [];
    return [
      `${resource.address}: the Grafana restore account pass permits only adopting the account and creating its token`,
    ];
  });
}
