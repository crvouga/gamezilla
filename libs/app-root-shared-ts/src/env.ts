export type RoomNamespace = {
  idFromName(name: string): object;
  get(id: object): { fetch: (request: Request) => Promise<Response> };
};

export type HyperdriveBinding = {
  readonly connectionString: string;
};

export type WorkerAssets = {
  readonly fetch: (request: Request) => Promise<Response>;
};

export type ApiWorkerEnv = {
  SECRETS_ENV?: string;
  API_URL?: string;
  DATABASE_URL?: string;
  BILLING_PROVIDER?: string;
  ADS_ENABLED?: string;
  ADSENSE_CLIENT_ID?: string;
  ELEVEN_LABS_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  S3_BUCKET?: string;
  S3_ENDPOINT?: string;
  S3_REGION?: string;
  OBSERVABILITY_COLLECTOR_URL?: string;
  OBSERVABILITY_LOGS_URL?: string;
  OBSERVABILITY_METRICS_URL?: string;
  OBSERVABILITY_COLLECTOR_TOKEN?: string;
  OBSERVABILITY_COLLECTOR_USER?: string;
  OBSERVABILITY_ENABLED?: string;
  DEPLOYMENT_ENVIRONMENT?: string;
  DEPLOYMENT_PROTECTION?: string;
  FEATURE_FLAG_OVERRIDES?: string;
  ADMIN_ACCOUNT_IDS?: string;
  BUILD_SHA?: string;
  GITHUB_ADMIN_TOKEN?: string;
  FEEDBACK_GITHUB_REPOSITORY?: string;
  FEEDBACK_GITHUB_API_ORIGIN?: string;
  ROOM?: RoomNamespace;
  PUBSUB_HUB?: RoomNamespace;
  HYPERDRIVE?: HyperdriveBinding;
  ASSETS?: WorkerAssets;
  [key: string]:
    | string
    | RoomNamespace
    | HyperdriveBinding
    | WorkerAssets
    | undefined;
};

export class ConfigurationError extends Error {
  readonly __configuration_error = true as const;

  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

function readOptionalBinding(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

export const DEPLOYMENT_PROTECTION_BINDING = 'DEPLOYMENT_PROTECTION';

export type DeploymentProtection = 'production' | 'standard';

export function readDeploymentProtection(
  env: Pick<ApiWorkerEnv, 'DEPLOYMENT_PROTECTION'>
): DeploymentProtection {
  const raw = readOptionalBinding(env.DEPLOYMENT_PROTECTION);
  if (raw === null || raw === 'standard') return 'standard';
  if (raw === 'production') return 'production';
  throw new ConfigurationError(
    `${DEPLOYMENT_PROTECTION_BINDING} must be "production" or "standard", got ${JSON.stringify(raw)}`
  );
}

export function readSecretsEnvBinding(env: ApiWorkerEnv): string | null {
  return readOptionalBinding(env.SECRETS_ENV);
}

export function assertSecretsEnvBinding(env: ApiWorkerEnv): string {
  const secretsEnv = readSecretsEnvBinding(env);
  if (secretsEnv === null) {
    throw new ConfigurationError(
      'SECRETS_ENV is required (non-empty string). Set via wrangler secret or .dev.vars.'
    );
  }
  return secretsEnv;
}

export function readOptionalApiUrlOverride(env: ApiWorkerEnv): string | null {
  return readOptionalBinding(env.API_URL);
}

function nonBlankStrings(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null;
  const items: readonly unknown[] = value;
  const strings: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string' || item.trim().length === 0) return null;
    strings.push(item);
  }
  return strings;
}

function parseAdminAccountIdList(raw: string): readonly string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  return nonBlankStrings(parsed);
}

export function readAdminAccountIds(
  env: Pick<ApiWorkerEnv, 'ADMIN_ACCOUNT_IDS'>
): readonly string[] {
  const name = 'ADMIN_ACCOUNT_IDS';
  const raw = readOptionalBinding(env.ADMIN_ACCOUNT_IDS);
  if (raw === null) return [];
  const accountIds = parseAdminAccountIdList(raw);
  if (accountIds === null) {
    throw new ConfigurationError(
      `${name} must be a JSON array of non-empty strings`
    );
  }
  return [...new Set(accountIds.map((value) => value.trim()))].sort();
}

export const BILLING_PROVIDER_BINDING = 'BILLING_PROVIDER';

export function readBillingProviderBinding(env: ApiWorkerEnv): string | null {
  return readOptionalBinding(env.BILLING_PROVIDER)?.toLowerCase() ?? null;
}

const STORE_ONLY_PROVIDERS: ReadonlySet<string> = new Set(['apple', 'google']);

export function resolveCheckoutProvider(
  binding: string | null,
  configured: readonly string[]
): string | null {
  if (binding !== null) {
    if (!configured.includes(binding)) {
      throw new ConfigurationError(
        `BILLING_PROVIDER=${binding}, but ${binding} is not configured (configured: ${configured.join(', ') || 'none'})`
      );
    }
    return binding;
  }
  const webConfigured = configured.filter((p) => !STORE_ONLY_PROVIDERS.has(p));
  if (webConfigured.length > 1) {
    throw new ConfigurationError(
      `several billing providers are configured (${webConfigured.join(', ')}); set BILLING_PROVIDER to the one new checkouts go to`
    );
  }
  return webConfigured[0] ?? configured[0] ?? null;
}

export function readOptionalDatabaseUrlOverride(
  env: ApiWorkerEnv
): string | null {
  return readOptionalBinding(env.DATABASE_URL);
}

export function postgresConnectionString(
  env: ApiWorkerEnv,
  databaseUrl: string
): string {
  const viaHyperdrive = env.HYPERDRIVE?.connectionString.trim() ?? '';
  return viaHyperdrive.length > 0 ? viaHyperdrive : databaseUrl;
}

export function workerEnvToSecretRecord(
  env: ApiWorkerEnv
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}
