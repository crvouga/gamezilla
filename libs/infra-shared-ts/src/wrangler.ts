import { resolveIdentityPlaceholders } from '@libs/product-identity-shared-ts/identity-placeholders';
import type { EnvFile } from './env-file';
import { apiWorkerVars } from './env-file';
import { GLOBAL } from './global';
import {
  DISPOSABLE_DURABLE_OBJECT_CLASSES,
  type RoomMigration,
} from './worker-lifecycle';

export type WranglerConfig = Record<string, unknown>;

export type WorkerResources = {
  readonly hyperdriveId?: string;
  readonly roomMigrations?: readonly RoomMigration[];
};

export const HYPERDRIVE_BINDING = 'HYPERDRIVE';

type Migration = {
  readonly tag: string;
  readonly deleted_classes?: readonly string[];
};

export function workerName(env: EnvFile): string {
  return env.worker.name;
}

function reroot(path: string): string {
  return path.startsWith('/') ? path : `../${path.replace(/^\.\//, '')}`;
}

function rerootedAssets(assets: unknown): unknown {
  if (typeof assets !== 'object' || assets === null) return assets;
  const record = assets as Record<string, unknown>;
  const directory = record['directory'];
  return typeof directory === 'string'
    ? { ...record, directory: reroot(directory) }
    : record;
}

export function deletedDurableObjectClasses(
  base: WranglerConfig
): readonly string[] {
  const migrations = (base['migrations'] ?? []) as readonly Migration[];
  return migrations
    .flatMap((m) => m.deleted_classes ?? [])
    .filter((name) => !DISPOSABLE_DURABLE_OBJECT_CLASSES.has(name));
}

const DATABASE_CLOUD_REGION: Readonly<Record<string, string>> = {
  'us-east': 'aws:us-east-1',
  'us-west': 'aws:us-west-2',
  'eu-west': 'aws:eu-west-1',
  'eu-central': 'aws:eu-central-1',
};

export function databasePlacement(databaseRegion: string): {
  readonly region: string;
} {
  const region = DATABASE_CLOUD_REGION[databaseRegion];
  if (region === undefined) {
    throw new Error(
      `No cloud region is known for the database region '${databaseRegion}'; add it to DATABASE_CLOUD_REGION in libs/infra-shared-ts/src/wrangler.ts`
    );
  }
  return { region };
}

function assertEnvAgnostic(base: WranglerConfig): void {
  const deleted = deletedDurableObjectClasses(base);
  if (deleted.length > 0) {
    throw new Error(
      `wrangler config deletes Durable Object classes (${deleted.join(', ')}); that destroys their storage and is never allowed.`
    );
  }
  if ('placement' in base) {
    throw new Error(
      'wrangler.toml must not set placement: it is derived from the database region in libs/infra-shared-ts/tofu/global.tfvars.json.'
    );
  }
  if ('env' in base || 'routes' in base || 'route' in base) {
    throw new Error(
      'wrangler.toml must stay env-agnostic: no [env.*], routes or route (hostnames belong to libs/infra-shared-ts/tofu).'
    );
  }
}

export function renderWranglerConfig(
  committed: WranglerConfig,
  env: EnvFile,
  resources: WorkerResources = {}
): WranglerConfig {
  const base = resolveIdentityPlaceholders(committed);
  assertEnvAgnostic(base);
  const rendered: WranglerConfig = {
    ...base,
    name: workerName(env),
    vars: {
      ...((base['vars'] as Record<string, string> | undefined) ?? {}),
      DEPLOYMENT_ENVIRONMENT: env.env,
      DEPLOYMENT_PROTECTION: env.protection,
      ...apiWorkerVars(env),
    },
  };
  rendered['placement'] = databasePlacement(GLOBAL.planetscale.region);
  if (resources.hyperdriveId !== undefined) {
    rendered['hyperdrive'] = [
      { binding: HYPERDRIVE_BINDING, id: resources.hyperdriveId },
    ];
  }
  if (typeof base['main'] === 'string') rendered['main'] = reroot(base['main']);
  if ('assets' in base) rendered['assets'] = rerootedAssets(base['assets']);
  if (resources.roomMigrations !== undefined) {
    const migrations = (base['migrations'] ?? []) as readonly Migration[];
    for (const replacement of resources.roomMigrations) {
      if (!migrations.some((migration) => migration.tag === replacement.tag)) {
        throw new Error(
          `Room migration ${replacement.tag} is missing from the committed config`
        );
      }
    }
    rendered['migrations'] = migrations.map(
      (migration) =>
        resources.roomMigrations?.find((item) => item.tag === migration.tag) ??
        migration
    );
  }
  return rendered;
}
