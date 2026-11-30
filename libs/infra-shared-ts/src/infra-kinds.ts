import type { Kind } from './infra-kind-helpers';
import { CLOUDFLARE_KINDS } from './infra-kinds-cloudflare';
import { GITHUB_KINDS } from './infra-kinds-github';
import { GRAFANA_KINDS } from './infra-kinds-grafana';
import { INFISICAL_KINDS } from './infra-kinds-infisical';
import { OTHER_KINDS } from './infra-kinds-other';
import { PLANETSCALE_KINDS } from './infra-kinds-planetscale';

export type {
  Category,
  ExternalRef,
  Kind,
  Link,
  LinkContext,
} from './infra-kind-helpers';

export const KINDS: Readonly<Record<string, Kind>> = {
  ...CLOUDFLARE_KINDS,
  ...GRAFANA_KINDS,
  ...PLANETSCALE_KINDS,
  ...INFISICAL_KINDS,
  ...GITHUB_KINDS,
  ...OTHER_KINDS,
};

const PROVIDER_LOGO: Readonly<Record<string, string>> = {
  cloudflare: 'cloudflare',
  grafana: 'grafana',
  planetscale: 'planetscale',
  infisical: 'infisical',
  github: 'github',
  terraform: 'opentofu',
  random: 'hashicorp',
};

export function providerOf(type: string): string {
  return type.split('_')[0] ?? type;
}

export function kindOf(type: string): Kind {
  const known = KINDS[type];
  if (known !== undefined) return known;
  return {
    title: type,
    logo: PROVIDER_LOGO[providerOf(type)] ?? 'opentofu',
    category: 'Plumbing',
  };
}

export function providerLogo(provider: string): string {
  return PROVIDER_LOGO[provider] ?? 'opentofu';
}

const PROVIDER_TITLE: Readonly<Record<string, string>> = {
  cloudflare: 'Cloudflare',
  grafana: 'Grafana Cloud',
  planetscale: 'PlanetScale',
  infisical: 'Infisical',
  github: 'GitHub',
  terraform: 'OpenTofu',
  random: 'HashiCorp',
};

export function providerTitle(provider: string): string {
  return PROVIDER_TITLE[provider] ?? provider;
}

export function providerLogoOfTitle(title: string): string {
  const entry = Object.entries(PROVIDER_TITLE).find(([, t]) => t === title);
  return providerLogo(entry?.[0] ?? '');
}
