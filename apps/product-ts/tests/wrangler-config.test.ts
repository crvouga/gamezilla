import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SECURITY_CONTACT } from '@libs/app-root-shared-ts/app-metadata';
import { WEB_CLIENT_ORIGIN_BINDING } from '@libs/app-root-shared-ts/auth-provider';
import {
  BILLING_PROVIDER_BINDING,
  DEPLOYMENT_PROTECTION_BINDING,
  readDeploymentProtection,
} from '@libs/app-root-shared-ts/env';
import {
  LEGACY_ROOM_CLASS,
  ROOM_CLASS,
} from '@libs/infra-shared-ts/durable-object-names';
import {
  type EnvFile,
  envOrigins,
  isProductionEnv,
  oauthCallbackOrigin,
  parseEnvFile,
} from '@libs/infra-shared-ts/env-file';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import {
  ROOM_ARCHIVE_CLASS,
  ROOM_ARCHIVE_TAG,
  ROOM_MIGRATION_TAG,
  ROOM_TRANSFER_TAG,
  roomMigrations,
  type WorkerNamespace,
} from '@libs/infra-shared-ts/worker-lifecycle';
import type { WranglerConfig } from '@libs/infra-shared-ts/wrangler';
import {
  databasePlacement,
  deletedDurableObjectClasses,
  HYPERDRIVE_BINDING,
  renderWranglerConfig,
  workerName,
} from '@libs/infra-shared-ts/wrangler';
import { IDENTITY_PLACEHOLDERS } from '@libs/product-identity-shared-ts/identity-placeholders';
import { getApiWorkerSecrets } from '@libs/secrets-server-ts/registry';
import { workerSecretPayload } from '@libs/secrets-server-ts/worker-secrets';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { INHOUSE_AUTH_SECRET } from '@pkgs/auth-inhouse-server-ts/inhouse-auth-config';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { unstable_getDurableObjectClassNameToUseSQLiteMap } from 'wrangler';

function parseWranglerToml(text: string): WranglerConfig {
  const parsed: unknown = Bun.TOML.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new TypeError('wrangler.toml is not a table');
  return Object.fromEntries(Object.entries(parsed));
}

const base = parseWranglerToml(
  readFileSync(join(import.meta.dirname, '../wrangler.toml'), 'utf8')
);

const METRIC_AGGREGATE = {
  tag: 'v4-app-metric-aggregate',
  new_sqlite_classes: ['MetricAggregateDurableObject'],
};

const PUBSUB_HUB = {
  tag: 'v5-app-pubsub-hub',
  new_sqlite_classes: ['PubSubHubDurableObject'],
};

const METRIC_AGGREGATE_DELETED = {
  tag: 'v6-app-metric-aggregate-deleted',
  deleted_classes: ['MetricAggregateDurableObject'],
};

const HUB_RENAME = { from: 'PubSubHubDurableObject', to: 'PubSubHub' };

const DURABLE_OBJECT_NAMES = {
  tag: 'v7-app-durable-object-names',
  renamed_classes: [{ from: LEGACY_ROOM_CLASS, to: ROOM_CLASS }, HUB_RENAME],
};

const LATER_STEPS = [
  METRIC_AGGREGATE,
  PUBSUB_HUB,
  METRIC_AGGREGATE_DELETED,
  DURABLE_OBJECT_NAMES,
];

type TaggedStep = { readonly tag: string };

function isTaggedStep(value: unknown): value is TaggedStep {
  return (
    typeof value === 'object' &&
    value !== null &&
    'tag' in value &&
    typeof value.tag === 'string'
  );
}

function migrationsOf(config: WranglerConfig): readonly TaggedStep[] {
  const steps: unknown = config['migrations'];
  if (!Array.isArray(steps) || !steps.every(isTaggedStep))
    throw new TypeError('the config has no tagged migrations');
  return steps;
}

function stringVars(config: WranglerConfig): Record<string, string> {
  const vars: unknown = config['vars'];
  if (typeof vars !== 'object' || vars === null)
    throw new TypeError('the config has no vars table');
  const strings: Record<string, string> = {};
  for (const [name, value] of Object.entries(vars)) {
    if (typeof value !== 'string')
      throw new TypeError(`var ${name} is not a string`);
    strings[name] = value;
  }
  return strings;
}

describe('wrangler.toml', () => {
  test('replica endpoints follow its declared hosts regardless of copied vars', () => {
    assertProperty(
      'replica endpoint bindings follow the declared hosts',
      fc.property(fc.stringMatching(/^[a-z][a-z0-9]{0,12}$/), (label) => {
        const env = parseEnvFile(
          {
            ...ENV_FILES['dev'],
            hosts: {
              apex: `${label}.example.test`,
              web: `web-${label}.example.test`,
              api: `api-${label}.example.test`,
            },
          },
          'replica endpoint property'
        );
        const vars = stringVars(
          renderWranglerConfig(
            { ...base, vars: { API_URL: 'https://dev-api.stale.example' } },
            env
          )
        );
        expect(vars['API_URL']).toBe(`https://api-${label}.example.test`);
        expect(vars['WEB_CLIENT_ORIGIN']).toBe(
          `https://web-${label}.example.test`
        );
        expect(vars['WEB_CLIENT_APEX_ORIGIN']).toBe(
          `https://${label}.example.test`
        );
      })
    );
  });
  // regression: dev-client-stale-api-config
  test('copied endpoint settings cannot override the environment endpoints', () => {
    const copied = Object.fromEntries(
      getApiWorkerSecrets().map((entry) => [entry.name, 'fixture-value'])
    );
    copied['API_URL'] = 'https://dev-api.stale.example';
    const stale = {
      ...base,
      vars: {
        API_URL: copied['API_URL'],
        WEB_CLIENT_ORIGIN: 'https://obsolete-client.stale.example',
      },
    };
    for (const env of Object.values(ENV_FILES)) {
      const secrets = workerSecretPayload(env, copied);
      const vars = stringVars(renderWranglerConfig(stale, env));
      expect(vars['API_URL']).toBe(envOrigins(env).api);
      expect(vars['WEB_CLIENT_ORIGIN']).toBe(envOrigins(env).web);
      expect(vars['WEB_CLIENT_APEX_ORIGIN']).toBe(envOrigins(env).apex);
      expect(secrets['API_URL']).toBeUndefined();
      expect(secrets['SECRETS_ENV']).toBe(env.env);
    }
  });
});

describe('wrangler.toml', () => {
  // regression: api-worker-far-from-its-database
  test('the API Worker runs in the cloud region of its database', () => {
    expect(GLOBAL.planetscale.region).toBe('us-east');
    for (const env of Object.values(ENV_FILES)) {
      expect(renderWranglerConfig(base, env)['placement']).toEqual({
        region: 'aws:us-east-1',
      });
    }
    expect(databasePlacement('us-west')).toEqual({ region: 'aws:us-west-2' });
  });
  test('a database region without a known cloud region fails the render', () => {
    expect(() => databasePlacement('mars-north')).toThrow('mars-north');
  });
  test('placement is not committed beside the code config', () => {
    expect(base['placement']).toBeUndefined();
    expect(() =>
      renderWranglerConfig(
        { ...base, placement: { mode: 'smart' } },
        present(ENV_FILES['dev'], 'the dev environment')
      )
    ).toThrow('placement');
  });
});

describe('wrangler.toml', () => {
  test('renders the ordered retention and transfer steps for the pinned dev conflict', () => {
    const dev = present(ENV_FILES['dev'], 'the dev environment');
    const resolution = dev.worker.room_namespace_resolution;
    if (resolution === undefined) throw new Error('Resolution missing');
    const migrations = roomMigrations(dev, [
      {
        id: resolution.target_id,
        script: dev.worker.name,
        class: LEGACY_ROOM_CLASS,
      },
      {
        id: resolution.source_id,
        script: dev.worker.transfer_rooms_from ?? '',
        class: LEGACY_ROOM_CLASS,
      },
    ]);
    const rendered = renderWranglerConfig(base, dev, {
      roomMigrations: migrations,
    });
    expect(rendered['migrations']).toEqual([
      ...migrations.slice(0, 3),
      ...LATER_STEPS.slice(0, -1),
      migrations[3],
    ]);
    expect(migrations[1]).toEqual({
      tag: ROOM_ARCHIVE_TAG,
      renamed_classes: [{ from: LEGACY_ROOM_CLASS, to: ROOM_ARCHIVE_CLASS }],
    });
    expect(migrations[2]?.tag).toBe(ROOM_TRANSFER_TAG);
    expect(deletedDurableObjectClasses(rendered)).toEqual([]);
    expect(() =>
      renderWranglerConfig(
        { ...base, migrations: [{ tag: ROOM_MIGRATION_TAG }] },
        dev,
        { roomMigrations: migrations }
      )
    ).toThrow('missing from the committed config');
  });
});

describe('wrangler.toml', () => {
  test('adopts existing room storage and retains subsequent migration history', () => {
    for (const env of Object.values(ENV_FILES)) {
      const source = env.worker.transfer_rooms_from;
      if (source === undefined)
        throw new Error('Expected existing environment room Worker');
      const migration = roomMigrations(env, [
        { id: 'existing-data', script: source, class: LEGACY_ROOM_CLASS },
      ]);
      const later = { tag: 'v2-other-room', new_sqlite_classes: ['OtherRoom'] };
      const rendered = renderWranglerConfig(
        {
          ...base,
          migrations: [...migrationsOf(base), later],
        },
        env,
        { roomMigrations: migration }
      );
      const [adoption, names] = migration;
      expect(rendered['migrations']).toEqual([
        adoption,
        ...migrationsOf(base).slice(1, -1),
        names,
        later,
      ]);
      expect(migration).toEqual([
        {
          tag: ROOM_MIGRATION_TAG,
          transferred_classes: [
            { from: LEGACY_ROOM_CLASS, from_script: source, to: ROOM_CLASS },
          ],
        },
        {
          tag: DURABLE_OBJECT_NAMES.tag,
          renamed_classes: [HUB_RENAME],
        },
      ]);
    }
  });
  test('deletes no Durable Object class whose storage holds data', () => {
    expect(deletedDurableObjectClasses(base)).toEqual([]);
    const env = Object.values(ENV_FILES)[0];
    if (env === undefined) throw new Error('No environment');
    expect(() =>
      renderWranglerConfig(
        {
          ...base,
          migrations: [
            ...migrationsOf(base),
            { tag: 'v7-drop-rooms', deleted_classes: [LEGACY_ROOM_CLASS] },
          ],
        },
        env
      )
    ).toThrow('never allowed');
  });
});

describe('wrangler.toml', () => {
  // regression: production-cron-registration-stalled
  test("renders for every environment under that environment's Worker name", () => {
    for (const env of Object.values(ENV_FILES)) {
      const rendered = renderWranglerConfig(base, env);
      expect(rendered['name']).toBe(workerName(env));
      expect(rendered['main']).toBe('../src/worker.ts');
      expect(rendered['assets']).toEqual({
        directory: '../dist',
        binding: 'ASSETS',
        not_found_handling: 'none',
        run_worker_first: ['/api', '/api/*', '/robots.txt', '/ads.txt'],
      });
      expect(rendered['triggers']).toEqual({ crons: ['* * * * *'] });
      expect(rendered['durable_objects']).toEqual({
        bindings: [
          {
            name: 'ROOM',
            class_name: ROOM_CLASS,
          },
          {
            name: 'PUBSUB_HUB',
            class_name: 'PubSubHub',
          },
        ],
      });
    }
  });
});

function roomInventories(env: EnvFile): readonly WorkerNamespace[][] {
  const previous = env.worker.transfer_rooms_from ?? '';
  return [
    [{ id: 'rooms', script: env.worker.name, class: LEGACY_ROOM_CLASS }],
    [{ id: 'rooms', script: env.worker.name, class: ROOM_CLASS }],
    [{ id: 'rooms', script: previous, class: LEGACY_ROOM_CLASS }],
    [{ id: 'rooms', script: previous, class: ROOM_CLASS }],
  ];
}

describe('wrangler.toml', () => {
  // regression: durable-object-class-rename
  test('Wrangler accepts the whole history that renames the rooms and hub, before and after the rename', () => {
    for (const env of Object.values(ENV_FILES)) {
      for (const inventory of roomInventories(env)) {
        const rendered = renderWranglerConfig(base, env, {
          roomMigrations: roomMigrations(env, inventory),
        });
        const sqlite = unstable_getDurableObjectClassNameToUseSQLiteMap(
          structuredClone(migrationsOf(rendered))
        );
        const transferPending = inventory[0]?.script !== env.worker.name;
        expect(sqlite.get(ROOM_CLASS)).toBe(transferPending ? undefined : true);
        expect(sqlite.get('PubSubHub')).toBe(true);
        expect(sqlite.has(LEGACY_ROOM_CLASS)).toBe(false);
        expect(sqlite.has('PubSubHubDurableObject')).toBe(false);
      }
    }
  });

  test('every environment creates the live-update hub and deletes the retired metrics writer after the room history, whatever that history is', () => {
    for (const env of Object.values(ENV_FILES)) {
      const histories = [env.worker.name, env.worker.transfer_rooms_from].map(
        (script) =>
          roomMigrations(env, [
            {
              id: 'existing-rooms',
              script: script ?? '',
              class: LEGACY_ROOM_CLASS,
            },
          ])
      );
      for (const history of histories) {
        const rendered = migrationsOf(
          renderWranglerConfig(base, env, { roomMigrations: history })
        );
        expect(rendered.slice(-LATER_STEPS.length, -1)).toEqual(
          LATER_STEPS.slice(0, -1)
        );
        expect(rendered.map((migration) => migration.tag)).toEqual([
          ROOM_MIGRATION_TAG,
          ROOM_ARCHIVE_TAG,
          ROOM_TRANSFER_TAG,
          ...LATER_STEPS.map((migration) => migration.tag),
        ]);
      }
    }
  });
});

describe('wrangler.toml', () => {
  test('the committed config leaves names to the identity, and no placeholder ships', () => {
    expect(base['name']).toBe('{namespace}');
    for (const env of Object.values(ENV_FILES)) {
      const rendered = JSON.stringify(renderWranglerConfig(base, env));
      for (const name of IDENTITY_PLACEHOLDERS)
        expect({
          env: env.env,
          placeholder: rendered.includes(`{${name}}`),
        }).toEqual({ env: env.env, placeholder: false });
    }
  });

  test('boots every environment knowing whether it is production from its env file, not its name', () => {
    const staging = parseEnvFile(
      {
        ...ENV_FILES['dev'],
        env: 'staging',
        protection: 'standard',
      },
      'synthetic staging.tfvars.json'
    );
    for (const env of [...Object.values(ENV_FILES), staging]) {
      const vars = stringVars(renderWranglerConfig(base, env));
      expect(vars[DEPLOYMENT_PROTECTION_BINDING]).toBe(env.protection);
      expect(readDeploymentProtection(vars)).toBe(env.protection);
      expect(readDeploymentProtection(vars) === 'production').toBe(
        isProductionEnv(env)
      );
    }
  });

  test('a Worker with no rendered protection (wrangler dev, localhost stack) is not production', () => {
    expect(readDeploymentProtection({})).toBe('standard');
    expect(() =>
      readDeploymentProtection({ DEPLOYMENT_PROTECTION: 'prd' })
    ).toThrow(/production" or "standard/);
  });
});

describe('wrangler.toml', () => {
  test('boots every environment with its web origin and its OAuth callback origin', () => {
    for (const env of Object.values(ENV_FILES)) {
      const vars = stringVars(renderWranglerConfig(base, env));
      expect(vars[WEB_CLIENT_ORIGIN_BINDING]).toBe(envOrigins(env).web);
      expect(vars[BILLING_PROVIDER_BINDING]).toBe(env.billing.provider);
      expect(vars[INHOUSE_AUTH_SECRET.oauthCallbackOrigin]).toBe(
        oauthCallbackOrigin(env)
      );
    }
  });
});

describe('wrangler.toml AdSense bindings', () => {
  test('can publish an AdSense publisher before enabling ads', () => {
    const production = ENV_FILES['prd'];
    if (production === undefined)
      throw new Error('Missing production environment');
    const publisher = 'ca-pub-1234567890123456';
    const configured = parseEnvFile(
      {
        ...production,
        worker: { ...production.worker, adsense: { publisher_id: publisher } },
      },
      'synthetic production.tfvars.json'
    );
    const vars = stringVars(renderWranglerConfig(base, configured));
    expect(vars['ADSENSE_CLIENT_ID']).toBe(publisher);
    expect(vars['ADS_ENABLED']).toBe('false');
  });

  test('the release can use an injected publisher with a declarative serving switch', () => {
    const production = ENV_FILES['prd'];
    if (production === undefined)
      throw new Error('Missing production environment');
    const configured = parseEnvFile(
      {
        ...production,
        worker: { ...production.worker, adsense: { enabled: true } },
      },
      'synthetic production.tfvars.json'
    );
    const publisher = 'ca-pub-1234567890123456';
    const bindings = Object.fromEntries(
      getApiWorkerSecrets().map((entry) => [entry.name, 'fixture-value'])
    );
    expect(
      workerSecretPayload(configured, {
        ...bindings,
        ADSENSE_CLIENT_ID: publisher,
      })['ADSENSE_CLIENT_ID']
    ).toBe(publisher);
    const vars = stringVars(renderWranglerConfig(base, configured));
    expect(vars['ADSENSE_CLIENT_ID']).toBeUndefined();
    expect(vars['ADS_ENABLED']).toBe('true');
  });

  test("binds the environment's Hyperdrive config as HYPERDRIVE", () => {
    for (const env of Object.values(ENV_FILES)) {
      const hyperdriveId = '0123456789abcdef0123456789abcdef';
      expect(
        renderWranglerConfig(base, env, { hyperdriveId })['hyperdrive']
      ).toEqual([{ binding: HYPERDRIVE_BINDING, id: hyperdriveId }]);
      expect(renderWranglerConfig(base, env)['hyperdrive']).toBe(undefined);
    }
  });
});

describe('security.txt', () => {
  // regression: security-report-route-missing
  test('the shipped assets name the security contact (RFC 9116)', () => {
    const text = readFileSync(
      join(import.meta.dirname, '../public/.well-known/security.txt'),
      'utf8'
    );
    const fields = new Map(
      text
        .trim()
        .split('\n')
        .map((line) => {
          const at = line.indexOf(': ');
          return [line.slice(0, at), line.slice(at + 2)] as const;
        })
    );
    expect(fields.get('Contact')).toBe(`mailto:${SECURITY_CONTACT}`);
    const expires = fields.get('Expires') ?? '';
    expect(new Date(expires).toISOString()).toBe(expires);
  });
});
