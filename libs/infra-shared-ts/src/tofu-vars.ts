import { resolveIdentityPlaceholders } from '@libs/product-identity-shared-ts/identity-placeholders';
import {
  PRODUCT,
  type ProductIdentity,
} from '@libs/product-identity-shared-ts/product-identity';

type Json = Record<string, unknown>;

function isJson(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function object(value: unknown): Json {
  return isJson(value) ? value : {};
}

const EXTERNAL_KEYS: Readonly<Record<string, readonly string[]>> = {
  planetscale: ['organization'],
  github: ['owner', 'repo'],
  global_imports: ['github_repository'],
};

function refuseExternalKeys(vars: Json): void {
  for (const [section, keys] of Object.entries(EXTERNAL_KEYS)) {
    for (const key of keys) {
      if (key in object(vars[section]))
        throw new Error(
          `global.tfvars.json: ${section}.${key} comes from the product identity's external identifiers; remove it from the file`
        );
    }
  }
}

export function resolveGlobalVars(
  source: unknown,
  identity: ProductIdentity = PRODUCT
): Json {
  const vars = object(resolveIdentityPlaceholders(source, identity));
  refuseExternalKeys(vars);
  const { external } = identity;
  const [owner = '', repo = ''] = external.sourceRepository.split('/');
  const github = object(vars['github']);
  const listed = Array.isArray(github['environments'])
    ? github['environments']
    : [];
  const resolved: Json = {
    ...vars,
    planetscale: {
      ...object(vars['planetscale']),
      organization: external.planetscaleOrganization,
    },
    github: {
      owner,
      ...github,
      repo,
      environments: [...external.githubEnvironments, ...listed],
    },
  };
  if ('global_imports' in vars)
    resolved['global_imports'] = {
      ...object(vars['global_imports']),
      github_repository: repo,
    };
  return resolved;
}

export function resolveEnvVars(
  source: unknown,
  identity: ProductIdentity = PRODUCT
): Json {
  return object(resolveIdentityPlaceholders(source, identity));
}
