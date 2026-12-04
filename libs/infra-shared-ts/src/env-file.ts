import { z } from 'zod';
import { GITHUB_REPOSITORY } from './global';
import { resolveEnvVars } from './tofu-vars';

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
const hostname = z
  .string()
  .regex(/^(?=.{1,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/, 'must be a lowercase FQDN');
const id = z.string().min(1);

export const envFileSchema = z
  .object({
    env: slug,
    display_name: z.string().min(1),
    suffix: slug,
    worker: z
      .object({
        name: slug,
        transfer_rooms_from: slug.optional(),
        room_namespace_resolution: z
          .object({ source_id: id, target_id: id })
          .strict()
          .optional(),
        adsense: z
          .object({
            publisher_id: z
              .string()
              .regex(/^ca-pub-\d{16}$/)
              .optional(),
            enabled: z.boolean().default(false),
          })
          .strict()
          .optional(),
        admin_account_ids: z.array(id).default([]),
      })
      .strict(),
    protection: z.enum(['production', 'standard']),
    cloudflare: z.object({ account_id: id, zone_name: hostname }).strict(),
    hosts: z
      .object({
        apex: hostname,
        web: hostname,
        api: hostname,
        auth: hostname.optional(),
      })
      .strict(),
    billing: z.object({ provider: z.enum(['stripe', 'paddle']) }).strict(),
    synthetic_monitoring: z
      .object({ every_seconds: z.number().int().min(60).max(3600) })
      .strict()
      .default({ every_seconds: 3600 }),
    secrets: z
      .object({ regenerate: z.array(z.string()).optional() })
      .strict()
      .optional(),
    imports: z
      .object({
        foundation: z
          .object({
            secrets: z.array(z.string()).optional(),
            grafana_access_policies: z.boolean().optional(),
          })
          .catchall(id)
          .optional(),
        edge: z
          .object({ custom_domains: z.record(z.string(), id).optional() })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type EnvFile = z.infer<typeof envFileSchema>;

export type EnvProtection = EnvFile['protection'];

export function isProductionEnv(env: EnvFile): boolean {
  return env.protection === 'production';
}

export function productionEnvNames(
  envs: readonly EnvFile[]
): readonly string[] {
  return envs.filter(isProductionEnv).map((env) => env.env);
}

export function parseEnvFile(raw: unknown, source: string): EnvFile {
  const result = envFileSchema.safeParse(resolveEnvVars(raw));
  if (result.success) return result.data;
  throw new Error(`${source}: ${z.prettifyError(result.error)}`);
}

export function envHostnames(env: EnvFile): readonly string[] {
  return Object.values(env.hosts).filter((host) => host !== undefined);
}

export function statefulIdentities(
  env: EnvFile
): Readonly<Record<string, string>> {
  const identities: Record<string, string> = {
    env: env.env,
    suffix: env.suffix,
    'worker:product': env.worker.name,
  };
  for (const [name, host] of Object.entries(env.hosts))
    if (host !== undefined) identities[`host:${name}`] = host;
  return identities;
}

export function sharedIdentities(envs: readonly EnvFile[]): readonly string[] {
  const owner = new Map<string, string>();
  const clashes: string[] = [];
  for (const env of envs) {
    for (const [key, value] of Object.entries(statefulIdentities(env))) {
      const kind = key.split(':')[0];
      const claim = `${kind}=${value}`;
      const previous = owner.get(claim);
      if (previous !== undefined) {
        clashes.push(`${claim} is claimed by both ${previous} and ${env.env}`);
      }
      owner.set(claim, env.env);
    }
  }
  return clashes;
}

export type EnvOrigins = {
  readonly apex: string;
  readonly web: string;
  readonly api: string;
};

export function envOrigins(env: EnvFile): EnvOrigins {
  return {
    apex: `https://${env.hosts.apex}`,
    web: `https://${env.hosts.web}`,
    api: `https://${env.hosts.api}`,
  };
}

export function oauthCallbackOrigin(env: EnvFile): string {
  return env.hosts.auth === undefined
    ? envOrigins(env).api
    : `https://${env.hosts.auth}`;
}

export function apiWorkerVars(env: EnvFile): Readonly<Record<string, string>> {
  return {
    API_URL: envOrigins(env).api,
    WEB_CLIENT_ORIGIN: envOrigins(env).web,
    WEB_CLIENT_APEX_ORIGIN: envOrigins(env).apex,
    OAUTH_CALLBACK_ORIGIN: oauthCallbackOrigin(env),
    BILLING_PROVIDER: env.billing.provider,
    ADS_ENABLED: String(env.worker.adsense?.enabled ?? false),
    ...(env.worker.adsense?.publisher_id === undefined
      ? {}
      : {
          ADSENSE_CLIENT_ID: env.worker.adsense.publisher_id,
        }),
    FEEDBACK_GITHUB_REPOSITORY: GITHUB_REPOSITORY,
    ADMIN_ACCOUNT_IDS: JSON.stringify(env.worker.admin_account_ids),
  };
}
