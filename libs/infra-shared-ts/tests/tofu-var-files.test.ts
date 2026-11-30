import { describe, expect, test } from 'bun:test';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import { GLOBAL, globalFileSchema } from '@libs/infra-shared-ts/global';
import {
  GLOBAL_STACKS,
  STACKS,
  type Target,
  varFileArgs,
  varFiles,
} from '@libs/infra-shared-ts/tofu-command';
import { resolvedVarFiles } from '@libs/infra-shared-ts/tofu-var-files';
import { resolveGlobalVars } from '@libs/infra-shared-ts/tofu-vars';
import { syntheticIdentity } from '@libs/product-brand-shared-ts/synthetic-identity';
import {
  apiHost,
  brandHost,
} from '@libs/product-identity-shared-ts/brand-hosts';
import { IDENTITY_PLACEHOLDERS } from '@libs/product-identity-shared-ts/identity-placeholders';
import {
  NAMESPACE,
  PRODUCT,
  PRODUCT_NAME,
} from '@libs/product-identity-shared-ts/product-identity';
import { technicalName } from '@libs/product-identity-shared-ts/technical-names';

/**
 * The committed var files hold placeholders; OpenTofu reads these resolved
 * copies. Every value is pinned from the identity, so a resolved file that
 * differs from what the infrastructure was created with fails here before a
 * plan could rename anything.
 */
const FILES = resolvedVarFiles();
const ACCOUNT = '2698e76355a8c8d1ee21e15fa9fd44f7';
const [OWNER, REPO] = PRODUCT.external.sourceRepository.split('/');

function parsed(
  files: ReadonlyMap<string, string>,
  path: string
): Record<string, unknown> {
  const text = files.get(path);
  if (text === undefined) throw new Error(`no resolved ${path}`);
  return JSON.parse(text) as Record<string, unknown>;
}

describe('resolved OpenTofu var files', () => {
  test('global: names follow the namespace, hosts the domain, accounts the external ids', () => {
    expect(parsed(FILES, 'global.tfvars.json')).toMatchObject({
      project: NAMESPACE,
      brand_name: PRODUCT_NAME,
      state: { account_id: ACCOUNT, bucket: technicalName(['tofu', 'state']) },
      planetscale: {
        organization: PRODUCT.external.planetscaleOrganization,
        region: 'us-east',
      },
      github: {
        owner: OWNER,
        repo: REPO,
        settings: { homepage_url: '' },
        environments: [...PRODUCT.external.githubEnvironments, 'production'],
      },
      global_imports: { github_repository: REPO },
      shared_data: { account_id: ACCOUNT, bucket: technicalName(['shared']) },
    });
  });

  test('dev: its Worker and retired Workers follow the namespace, its hosts the domain', () => {
    expect(parsed(FILES, 'envs/dev.tfvars.json')).toMatchObject({
      worker: {
        name: technicalName(['dev']),
        transfer_rooms_from: technicalName(['room', 'development']),
        retire: [
          technicalName(['preview']),
          technicalName(['admin', 'dev']),
          technicalName(['api', 'development']),
          technicalName(['client', 'development']),
          technicalName(['room', 'development']),
        ],
      },
      cloudflare: { account_id: ACCOUNT, zone_name: brandHost() },
      hosts: {
        apex: brandHost('dev'),
        web: brandHost('www-dev'),
        api: brandHost('api-dev'),
        broker: brandHost('emqx-dev'),
      },
    });
  });

  test('prd: its Worker, retired Workers and adopted bucket follow the namespace, its hosts the domain', () => {
    expect(parsed(FILES, 'envs/prd.tfvars.json')).toMatchObject({
      worker: {
        name: technicalName(['prod']),
        transfer_rooms_from: technicalName(['room', 'production']),
        retire: [
          technicalName(['admin', 'prod']),
          technicalName(['api', 'production']),
          technicalName(['client', 'production']),
          technicalName(['room', 'production']),
          technicalName(['storybook']),
          technicalName(['auth', 'relay']),
        ],
      },
      cloudflare: { account_id: ACCOUNT, zone_name: brandHost() },
      hosts: {
        apex: brandHost(),
        web: brandHost('www'),
        api: apiHost(),
        broker: brandHost('emqx'),
        auth: brandHost('auth'),
      },
      imports: {
        foundation: {
          r2_bucket: `${ACCOUNT}/${technicalName(['production'])}/default`,
        },
      },
    });
  });

  // regression: edge-auth-domain-held-by-relay
  test('prd adopts the auth domain the retired relay holds instead of creating a second one', () => {
    const imports = (
      parsed(FILES, 'envs/prd.tfvars.json') as {
        imports: { edge: { custom_domains: Record<string, string> } };
      }
    ).imports.edge.custom_domains;
    // Cloudflare answers a create for a hostname another Worker holds with
    // 409 "already in use by other custom domain" (Infra run 46202434760).
    expect(imports['auth']).toBe(
      `${ACCOUNT}/e47b89cf0d337d624a7a6097942956384c8f3f77`
    );
  });

  test('a global stack reads every env file by name', () => {
    const { envs } = parsed(FILES, 'envs.tfvars.json') as {
      envs: Record<string, unknown>;
    };
    expect(Object.keys(envs).sort()).toEqual(Object.keys(ENV_FILES).sort());
    for (const name of Object.keys(ENV_FILES))
      expect(envs[name]).toEqual(parsed(FILES, `envs/${name}.tfvars.json`));
  });

  test('no placeholder reaches OpenTofu', () => {
    for (const [path, text] of FILES)
      for (const name of IDENTITY_PLACEHOLDERS)
        expect({ path, placeholder: text.includes(`{${name}}`) }).toEqual({
          path,
          placeholder: false,
        });
  });

  test('TypeScript readers see the values OpenTofu receives', () => {
    const global = parsed(FILES, 'global.tfvars.json');
    expect(GLOBAL).toMatchObject(global);
    for (const [name, env] of Object.entries(ENV_FILES))
      expect(env).toMatchObject(parsed(FILES, `envs/${name}.tfvars.json`));
  });

  // regression: repository-empty-homepage
  test.each([
    ['', true],
    ['https://example.com', true],
    ['not-a-url', false],
    [' ', false],
  ])('repository homepage %j is accepted: %j', (homepage, accepted) => {
    const result = globalFileSchema.safeParse({
      ...GLOBAL,
      github: {
        ...GLOBAL.github,
        settings: { ...GLOBAL.github.settings, homepage_url: homepage },
      },
    });
    expect(result.success).toBe(accepted);
  });

  test('every file a stack is handed is written, under the tofu cache', () => {
    const paths = { tofuDir: '/repo/tofu', cacheDir: '/repo/cache' };
    const targets = STACKS.flatMap((stack): Target[] =>
      GLOBAL_STACKS.includes(stack)
        ? [{ stack, env: null }]
        : Object.keys(ENV_FILES).map((env) => ({ stack, env }))
    );
    for (const target of targets) {
      for (const file of varFiles(target)) expect(FILES.has(file)).toBe(true);
      for (const arg of varFileArgs(paths, target))
        expect(arg).toStartWith('-var-file=/repo/cache/vars/');
    }
  });

  test('an identifier registered elsewhere comes only from the identity', () => {
    expect(() =>
      resolveGlobalVars({ github: { repo: 'another-repository' } })
    ).toThrow('github.repo');
    expect(() =>
      resolveGlobalVars({ planetscale: { organization: 'another-org' } })
    ).toThrow('planetscale.organization');
  });
});

type Leaves = Map<string, unknown>;

function leaves(value: unknown, path: string, into: Leaves): Leaves {
  if (typeof value === 'object' && value !== null)
    for (const [key, item] of Object.entries(value))
      leaves(item, path === '' ? key : `${path}.${key}`, into);
  else into.set(path, value);
  return into;
}

function changedLeaves(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>
): Map<string, unknown> {
  const changed = new Map<string, unknown>();
  for (const [file, text] of before) {
    const was = leaves(JSON.parse(text), '', new Map());
    const now = leaves(JSON.parse(after.get(file) ?? '{}'), '', new Map());
    expect([...now.keys()]).toEqual([...was.keys()]);
    for (const [path, value] of was)
      if (now.get(path) !== value)
        changed.set(`${file}:${path}`, now.get(path));
  }
  return changed;
}

describe('a rebrand', () => {
  test('changes only hostnames, the zone and the display name; every namespace-derived name stays', () => {
    const synthetic = syntheticIdentity();
    const changed = changedLeaves(FILES, resolvedVarFiles(synthetic));
    const hostsOf = (env: string, prefix: string) =>
      [
        'cloudflare.zone_name',
        ...Object.keys(ENV_FILES[env]?.hosts ?? {}).map((h) => `hosts.${h}`),
      ].map((path) => `${prefix}${path}`);
    expect([...changed.keys()].sort()).toEqual(
      [
        'global.tfvars.json:brand_name',
        ...Object.keys(ENV_FILES).flatMap((env) => [
          ...hostsOf(env, `envs/${env}.tfvars.json:`),
          ...hostsOf(env, `envs.tfvars.json:envs.${env}.`),
        ]),
      ].sort()
    );
    for (const [path, value] of changed) {
      if (path.endsWith(':brand_name'))
        expect(value).toBe(synthetic.brand.name);
      else expect(String(value)).toEndWith(synthetic.brand.domain);
    }
  });
});
