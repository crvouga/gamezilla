export type Stack =
  | 'bootstrap'
  | 'fleet'
  | 'foundation'
  | 'edge'
  | 'restore-drill';

export const STACKS: readonly Stack[] = [
  'bootstrap',
  'fleet',
  'foundation',
  'edge',
  'restore-drill',
];

export const GLOBAL_STACKS: readonly Stack[] = ['bootstrap', 'fleet'];

export const ENV_STACKS: readonly Stack[] = ['foundation', 'edge'];

export type TofuPaths = {
  readonly tofuDir: string;
  readonly cacheDir: string;
};

export type Target = {
  readonly stack: Stack;
  readonly env: string | null;
};

export function stackDir(paths: TofuPaths, stack: Stack): string {
  return `${paths.tofuDir}/stacks/${stack}`;
}

export const GLOBAL_VAR_FILE = 'global.tfvars.json';

export const ENVS_VAR_FILE = 'envs.tfvars.json';

export function envVarFile(env: string): string {
  return `envs/${env}.tfvars.json`;
}

export function varsDir(paths: TofuPaths): string {
  return `${paths.cacheDir}/vars`;
}

function targetLabel(target: Target): string {
  return `${target.stack}-${target.env ?? 'global'}`;
}

export function planFilePath(paths: TofuPaths, target: Target): string {
  return `${paths.cacheDir}/${targetLabel(target)}.tfplan`;
}

export function varFiles(target: Target): readonly string[] {
  if (target.env === null) return [GLOBAL_VAR_FILE, ENVS_VAR_FILE];
  return [GLOBAL_VAR_FILE, envVarFile(target.env)];
}

export function varFileArgs(paths: TofuPaths, target: Target): string[] {
  return varFiles(target).map((file) => `-var-file=${varsDir(paths)}/${file}`);
}

function chdir(paths: TofuPaths, target: Target): string {
  return `-chdir=${stackDir(paths, target.stack)}`;
}

export function initArgs(paths: TofuPaths, target: Target): readonly string[] {
  return [
    chdir(paths, target),
    'init',
    '-input=false',
    '-reconfigure',
    ...varFileArgs(paths, target),
  ];
}

export function migrateStateArgs(
  paths: TofuPaths,
  target: Target
): readonly string[] {
  return [
    chdir(paths, target),
    'init',
    '-input=false',
    '-migrate-state',
    '-force-copy',
    ...varFileArgs(paths, target),
  ];
}

export type PlanOptions = {
  readonly lock?: boolean;
};

function planLockArgs(options?: PlanOptions): readonly string[] {
  return options?.lock === false ? ['-lock=false'] : [];
}

export function planArgs(
  paths: TofuPaths,
  target: Target,
  options?: PlanOptions
): readonly string[] {
  return [
    chdir(paths, target),
    'plan',
    '-input=false',
    '-detailed-exitcode',
    ...planLockArgs(options),
    ...varFileArgs(paths, target),
    `-out=${planFilePath(paths, target)}`,
  ];
}

export function showArgs(paths: TofuPaths, target: Target): readonly string[] {
  return [chdir(paths, target), 'show', '-json', planFilePath(paths, target)];
}

export function applyArgs(paths: TofuPaths, target: Target): readonly string[] {
  return [
    chdir(paths, target),
    'apply',
    '-input=false',
    planFilePath(paths, target),
  ];
}

export function outputArgs(
  paths: TofuPaths,
  target: Target
): readonly string[] {
  return [
    chdir(paths, target),
    'output',
    '-json',
    ...varFileArgs(paths, target),
  ];
}

const STATE_CREDENTIALS: Readonly<Record<string, string>> = {
  AWS_ACCESS_KEY_ID: 'TOFU_STATE_ACCESS_KEY_ID',
  AWS_SECRET_ACCESS_KEY: 'TOFU_STATE_SECRET_ACCESS_KEY',
};

const EDGE: Readonly<Record<string, string>> = {
  TF_VAR_state_passphrase: 'TOFU_STATE_PASSPHRASE',
  CLOUDFLARE_API_TOKEN: 'CLOUDFLARE_API_TOKEN',
  ...STATE_CREDENTIALS,
};

export const CREDENTIAL_ENV: Readonly<
  Record<Stack, Readonly<Record<string, string>>>
> = {
  edge: EDGE,
  foundation: {
    ...EDGE,
    GITHUB_TOKEN: 'GITHUB_ADMIN_TOKEN',
    PLANETSCALE_SERVICE_TOKEN_ID: 'PLANETSCALE_SERVICE_TOKEN_ID',
    PLANETSCALE_SERVICE_TOKEN: 'PLANETSCALE_SERVICE_TOKEN',
    GRAFANA_CLOUD_ACCESS_POLICY_TOKEN: 'GRAFANA_CLOUD_API_TOKEN',
  },
  fleet: {
    TF_VAR_state_passphrase: 'TOFU_STATE_PASSPHRASE',
    CLOUDFLARE_API_TOKEN: 'CLOUDFLARE_API_TOKEN',
    GITHUB_TOKEN: 'GITHUB_ADMIN_TOKEN',
    ...STATE_CREDENTIALS,
  },
  'restore-drill': {
    TF_VAR_state_passphrase: 'TOFU_STATE_PASSPHRASE',
    PLANETSCALE_SERVICE_TOKEN_ID: 'PLANETSCALE_SERVICE_TOKEN_ID',
    PLANETSCALE_SERVICE_TOKEN: 'PLANETSCALE_SERVICE_TOKEN',
    ...STATE_CREDENTIALS,
  },
  bootstrap: {
    TF_VAR_state_passphrase: 'TOFU_STATE_PASSPHRASE',
    CLOUDFLARE_API_TOKEN: 'CLOUDFLARE_API_TOKEN',
    GITHUB_TOKEN: 'GITHUB_ADMIN_TOKEN',
    GRAFANA_CLOUD_ACCESS_POLICY_TOKEN: 'GRAFANA_CLOUD_API_TOKEN',
  },
};

export const ALERT_DISPATCH_CREDENTIALS: Readonly<Record<string, string>> = {
  TF_VAR_alert_dispatch_token: 'GITHUB_DISPATCH_TOKEN',
};

export const OPTIONAL_CREDENTIAL_ENV: Readonly<
  Partial<Record<Stack, Readonly<Record<string, string>>>>
> = {
  bootstrap: ALERT_DISPATCH_CREDENTIALS,
};

export type TofuEnvResult = {
  readonly env: Readonly<Record<string, string>>;
  readonly missing: readonly string[];
};

export function copyOptionalCredentials(
  secrets: Readonly<Record<string, string | undefined>>,
  mapping: Readonly<Record<string, string>>,
  env: Record<string, string>
): void {
  for (const [target, source] of Object.entries(mapping)) {
    const value = secrets[source]?.trim() ?? '';
    if (value.length > 0) env[target] = value;
  }
}

function copyCredentials(
  secrets: Readonly<Record<string, string | undefined>>,
  mapping: Readonly<Record<string, string>>,
  env: Record<string, string>
): string[] {
  const missing: string[] = [];
  for (const [target, source] of Object.entries(mapping)) {
    const value = secrets[source]?.trim() ?? '';
    if (value.length === 0) missing.push(source);
    else env[target] = value;
  }
  return missing;
}

export function tofuEnvironment(
  secrets: Readonly<Record<string, string | undefined>>,
  paths: TofuPaths,
  target: Target
): TofuEnvResult {
  const { env, missing } = tofuCredentialEnvironment(
    secrets,
    paths,
    target,
    CREDENTIAL_ENV[target.stack]
  );
  copyOptionalCredentials(
    secrets,
    OPTIONAL_CREDENTIAL_ENV[target.stack] ?? {},
    env
  );
  if (target.stack === 'bootstrap')
    copyCredentials(secrets, STATE_CREDENTIALS, env);
  return { env, missing };
}

export function tofuCredentialEnvironment(
  secrets: Readonly<Record<string, string | undefined>>,
  paths: TofuPaths,
  target: Target,
  mapping: Readonly<Record<string, string>>
): { env: Record<string, string>; missing: string[] } {
  const env: Record<string, string> = {
    TF_IN_AUTOMATION: '1',
    TF_INPUT: '0',
    TF_DATA_DIR: `${paths.cacheDir}/data/${targetLabel(target)}`,
    TF_PLUGIN_CACHE_DIR: `${paths.cacheDir}/plugins`,
  };
  const missing = copyCredentials(secrets, mapping, env);
  return { env, missing };
}

export function missingSecretsMessage(
  stack: Stack,
  missing: readonly string[]
): string {
  const hint = missing.some((name) => name.startsWith('TOFU_STATE_ACCESS'))
    ? 'run `bun run infra:bootstrap` first'
    : 'bun run secrets:seed';
  return `missing secrets for the ${stack} stack: ${missing.join(', ')} (${hint})`;
}

export function stateBackendExists(
  secrets: Readonly<Record<string, string | undefined>>
): boolean {
  return Object.values(STATE_CREDENTIALS).every(
    (name) => (secrets[name]?.trim() ?? '').length > 0
  );
}

export function localBackendOverride(statePath: string): string {
  return `terraform {\n  backend "local" {\n    path = ${JSON.stringify(statePath)}\n  }\n}\n`;
}
