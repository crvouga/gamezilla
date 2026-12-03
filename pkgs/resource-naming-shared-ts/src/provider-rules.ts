export type ProviderRule = {
  readonly minLength: number;
  readonly maxLength: number;
  readonly allowed: RegExp;
  readonly edge: RegExp;
  readonly lowercase: boolean;
  readonly globallyUnique: boolean;
};

const DNS_LABEL: ProviderRule = {
  minLength: 1,
  maxLength: 63,
  allowed: /^[a-z0-9-]+$/,
  edge: /^[a-z0-9]$/,
  lowercase: true,
  globallyUnique: false,
};

export const PROVIDER_RULES = {
  'dns-label': DNS_LABEL,
  'cloudflare-worker': DNS_LABEL,
  'cloudflare-r2-bucket': { ...DNS_LABEL, minLength: 3 },
  'cloudflare-hyperdrive': DNS_LABEL,
  'aws-s3-bucket': {
    minLength: 3,
    maxLength: 63,
    allowed: /^[a-z0-9.-]+$/,
    edge: /^[a-z0-9]$/,
    lowercase: true,
    globallyUnique: true,
  },
  'grafana-uid': {
    minLength: 1,
    maxLength: 40,
    allowed: /^[A-Za-z0-9_-]+$/,
    edge: /^[A-Za-z0-9]$/,
    lowercase: false,
    globallyUnique: false,
  },
} as const satisfies Record<string, ProviderRule>;

export type ResourceKind = keyof typeof PROVIDER_RULES;
