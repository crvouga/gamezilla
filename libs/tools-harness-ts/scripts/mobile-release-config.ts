import { androidApplicationId } from '@libs/product-identity-shared-ts/mobile-identity';

export const MOBILE_RELEASE_SPEC = {
  envs: {
    internal: 'mobile-internal',
    production: 'mobile-production',
    webProduction: 'production',
  },
  iosVars: ['APPLE_TEAM_ID', 'ASC_KEY_ID', 'ASC_ISSUER_ID'] as const,
  iosSecrets: [
    'ASC_KEY_P8_B64',
    'IOS_DISTRIBUTION_P12_B64',
    'IOS_P12_PASSWORD',
  ] as const,
  androidVars: [
    'ANDROID_KEY_ALIAS',
    'PLAY_WORKLOAD_IDENTITY_PROVIDER',
    'PLAY_PUBLISHER_SERVICE_ACCOUNT',
  ] as const,
  androidSecrets: [
    'ANDROID_UPLOAD_STORE_B64',
    'ANDROID_STORE_PASSWORD',
    'ANDROID_KEY_PASSWORD',
  ] as const,
  deepLinkVars: [
    'APPLE_APP_ID_PREFIX',
    'PLAY_APP_SIGNING_CERTIFICATES',
  ] as const,
  apiBillingSecrets: [
    'APPLE_IAP_KEY_ID',
    'APPLE_IAP_ISSUER_ID',
    'APPLE_IAP_PRIVATE_KEY',
    'APPLE_IAP_BUNDLE_ID',
    'APPLE_IAP_ENVIRONMENT',
    'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
    'GOOGLE_PLAY_PACKAGE_NAME',
    'GOOGLE_PLAY_PUBSUB_TOKEN',
  ] as const,
} as const;

export type ParsedMobileIdentity = {
  readonly brandName: string;
  readonly domain: string;
  readonly namespace: string;
  readonly sourceRepository: string;
  readonly githubOwner: string;
  readonly githubRepo: string;
  readonly appleBundleId: string;
  readonly androidPackageId: string;
};

export type GitHubEnvironmentState = {
  readonly exists: boolean;
  readonly mainOnlyPolicy: boolean;
  readonly adminsBypass: boolean;
  readonly variables: ReadonlySet<string>;
  readonly secrets: ReadonlySet<string>;
};

export type MobileReadinessSnapshot = {
  readonly identity: ParsedMobileIdentity | null;
  readonly identityError?: string | undefined;
  readonly mobileInternal: GitHubEnvironmentState;
  readonly mobileProduction: GitHubEnvironmentState;
  readonly production: GitHubEnvironmentState;
  readonly repoVariables: ReadonlySet<string>;
};

export type CheckStatus = 'ok' | 'missing' | 'warn';

export type ReadinessCheck = {
  readonly section:
    | 'identity'
    | 'environments'
    | 'ios'
    | 'android'
    | 'optional';
  readonly label: string;
  readonly status: CheckStatus;
  readonly detail: string;
};

export type ReadinessReport = {
  readonly checks: readonly ReadinessCheck[];
  readonly iosReady: boolean;
  readonly androidReady: boolean;
  readonly deepLinksReady: boolean;
  readonly billingReady: boolean;
};

const REVERSE_DNS = /^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/;
const APPLE_TEAM_ID_RE = /^[A-Z0-9]{10}$/;
const ASC_KEY_ID_RE = /^[A-Z0-9]{6,20}$/;
const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const GCP_PROJECT_RE = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const SHA256_FINGERPRINT_RE = /^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/;

function toEntryMap(value: unknown, label: string): Map<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return new Map(Object.entries(value));
}

function readNonEmptyString(
  entries: ReadonlyMap<string, unknown>,
  key: string,
  label: string
): string {
  const val = entries.get(key);
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new Error(`${label}.${key} must be a non-empty string`);
  }
  return val.trim();
}

export const MOBILE_VALIDATORS = {
  appleBundleId(value: string): string | null {
    const trimmed = value.trim();
    if (!REVERSE_DNS.test(trimmed)) {
      return 'Must be a reverse-DNS bundle identifier (e.g. app.example.mobile).';
    }
    if (trimmed.toLowerCase().startsWith('local.')) {
      return 'Placeholder local.* bundle IDs cannot be uploaded to App Store Connect.';
    }
    return null;
  },
  appleTeamId(value: string): string | null {
    return APPLE_TEAM_ID_RE.test(value.trim())
      ? null
      : 'Must be a 10-character uppercase alphanumeric Apple Team ID.';
  },
  ascKeyId(value: string): string | null {
    return ASC_KEY_ID_RE.test(value.trim())
      ? null
      : 'Must be an uppercase alphanumeric App Store Connect Key ID.';
  },
  ascIssuerId(value: string): string | null {
    return UUID_RE.test(value.trim())
      ? null
      : 'Must be a UUID App Store Connect Issuer ID.';
  },
  gcpProjectId(value: string): string | null {
    return GCP_PROJECT_RE.test(value.trim())
      ? null
      : 'Must be 6-30 lowercase letters, digits, or hyphens starting with a letter.';
  },
  sha256Fingerprint(value: string): string | null {
    const parts = value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (parts.length === 0) return 'Provide at least one SHA-256 fingerprint.';
    for (const part of parts) {
      if (!SHA256_FINGERPRINT_RE.test(part)) {
        return `Invalid SHA-256 fingerprint: ${part} (expected 32 colon-separated hex bytes).`;
      }
    }
    return null;
  },
} as const;

export function parseMobileIdentityJson(rawJson: string): ParsedMobileIdentity {
  const root = toEntryMap(JSON.parse(rawJson), 'PRODUCT_IDENTITY_JSON');
  const brand = toEntryMap(root.get('brand'), 'brand');
  const technical = toEntryMap(root.get('technical'), 'technical');
  const external = toEntryMap(root.get('external'), 'external');
  const namespace = readNonEmptyString(technical, 'namespace', 'technical');
  const sourceRepository = readNonEmptyString(
    external,
    'sourceRepository',
    'external'
  );
  const [githubOwner = '', githubRepo = ''] = sourceRepository.split('/');
  if (!githubOwner || !githubRepo) {
    throw new Error('external.sourceRepository must be owner/repo');
  }
  return {
    brandName: readNonEmptyString(brand, 'name', 'brand'),
    domain: readNonEmptyString(brand, 'domain', 'brand'),
    namespace,
    sourceRepository,
    githubOwner,
    githubRepo,
    appleBundleId: readNonEmptyString(external, 'appleBundleId', 'external'),
    androidPackageId: androidApplicationId({ technical: { namespace } }),
  };
}

export function updateIdentityAppleBundleId(
  rawJson: string,
  appleBundleId: string
): string {
  const err = MOBILE_VALIDATORS.appleBundleId(appleBundleId);
  if (err !== null) throw new Error(err);
  const root = toEntryMap(JSON.parse(rawJson), 'PRODUCT_IDENTITY_JSON');
  const external = toEntryMap(root.get('external'), 'external');
  external.set('appleBundleId', appleBundleId.trim());
  root.set('external', Object.fromEntries(external));
  return JSON.stringify(Object.fromEntries(root));
}

function missingNames(
  required: readonly string[],
  present: ReadonlySet<string>
): string[] {
  return required.filter((name) => !present.has(name));
}

function addIdentityChecks(
  checks: ReadinessCheck[],
  snapshot: MobileReadinessSnapshot
): boolean {
  if (snapshot.identity === null) {
    checks.push({
      section: 'identity',
      label: 'PRODUCT_IDENTITY_JSON',
      status: 'missing',
      detail: snapshot.identityError ?? 'Missing repository variable',
    });
    return false;
  }
  const bundleErr = MOBILE_VALIDATORS.appleBundleId(
    snapshot.identity.appleBundleId
  );
  checks.push({
    section: 'identity',
    label: 'Apple Bundle ID',
    status: bundleErr === null ? 'ok' : 'missing',
    detail:
      bundleErr === null
        ? snapshot.identity.appleBundleId
        : `${snapshot.identity.appleBundleId} — ${bundleErr}`,
  });
  checks.push({
    section: 'identity',
    label: 'Android Package ID',
    status: 'ok',
    detail: snapshot.identity.androidPackageId,
  });
  return bundleErr === null;
}

function addEnvironmentChecks(
  checks: ReadinessCheck[],
  snapshot: MobileReadinessSnapshot
): boolean {
  const internal = snapshot.mobileInternal;
  const internalOk = internal.exists && internal.mainOnlyPolicy;
  checks.push({
    section: 'environments',
    label: `GitHub env: ${MOBILE_RELEASE_SPEC.envs.internal}`,
    status: !internal.exists ? 'missing' : internalOk ? 'ok' : 'warn',
    detail: !internal.exists
      ? 'Environment missing'
      : internal.mainOnlyPolicy
        ? internal.adminsBypass
          ? 'main-only policy (admins bypass until bootstrap apply)'
          : 'main-only policy, no admin bypass'
        : 'Missing main-only branch deployment policy',
  });
  const prod = snapshot.mobileProduction;
  checks.push({
    section: 'environments',
    label: `GitHub env: ${MOBILE_RELEASE_SPEC.envs.production}`,
    status: prod.exists && prod.mainOnlyPolicy ? 'ok' : 'warn',
    detail: prod.exists
      ? 'Ready for manual Play production promotion'
      : 'Not created yet (created on merge via bootstrap OpenTofu or mobile:setup)',
  });
  return internalOk;
}

type PlatformCheckSpec = {
  readonly section: 'ios' | 'android';
  readonly title: string;
  readonly reqVars: readonly string[];
  readonly reqSecrets: readonly string[];
  readonly env: GitHubEnvironmentState;
};

function addPlatformChecks(
  checks: ReadinessCheck[],
  spec: PlatformCheckSpec
): boolean {
  const missingVars = missingNames(spec.reqVars, spec.env.variables);
  const missingSecrets = missingNames(spec.reqSecrets, spec.env.secrets);
  checks.push({
    section: spec.section,
    label: `${spec.title} variables`,
    status: missingVars.length === 0 ? 'ok' : 'missing',
    detail:
      missingVars.length === 0
        ? spec.reqVars.join(', ')
        : `Missing: ${missingVars.join(', ')}`,
  });
  checks.push({
    section: spec.section,
    label: `${spec.title} secrets`,
    status: missingSecrets.length === 0 ? 'ok' : 'missing',
    detail:
      missingSecrets.length === 0
        ? spec.reqSecrets.join(', ')
        : `Missing: ${missingSecrets.join(', ')}`,
  });
  return missingVars.length === 0 && missingSecrets.length === 0;
}

export function evaluateMobileReadiness(
  snapshot: MobileReadinessSnapshot
): ReadinessReport {
  const checks: ReadinessCheck[] = [];
  const bundleOk = addIdentityChecks(checks, snapshot);
  const envOk = addEnvironmentChecks(checks, snapshot);
  const iosCredsOk = addPlatformChecks(checks, {
    section: 'ios',
    title: 'TestFlight',
    reqVars: MOBILE_RELEASE_SPEC.iosVars,
    reqSecrets: MOBILE_RELEASE_SPEC.iosSecrets,
    env: snapshot.mobileInternal,
  });
  const androidCredsOk = addPlatformChecks(checks, {
    section: 'android',
    title: 'Google Play Internal',
    reqVars: MOBILE_RELEASE_SPEC.androidVars,
    reqSecrets: MOBILE_RELEASE_SPEC.androidSecrets,
    env: snapshot.mobileInternal,
  });
  const allWebVars = new Set([
    ...snapshot.repoVariables,
    ...snapshot.production.variables,
  ]);
  const missingLinkVars = missingNames(
    MOBILE_RELEASE_SPEC.deepLinkVars,
    allWebVars
  );
  checks.push({
    section: 'optional',
    label: 'Universal Links / App Links',
    status: missingLinkVars.length === 0 ? 'ok' : 'warn',
    detail:
      missingLinkVars.length === 0
        ? MOBILE_RELEASE_SPEC.deepLinkVars.join(', ')
        : `Optional until deep-link testing; missing: ${missingLinkVars.join(', ')}`,
  });
  const missingBilling = missingNames(
    MOBILE_RELEASE_SPEC.apiBillingSecrets,
    snapshot.production.secrets
  );
  checks.push({
    section: 'optional',
    label: 'API Store Billing secrets (production)',
    status: missingBilling.length === 0 ? 'ok' : 'warn',
    detail:
      missingBilling.length === 0
        ? 'All Apple & Google Play billing secrets configured'
        : `Optional until live IAP testing; missing ${missingBilling.length}/${MOBILE_RELEASE_SPEC.apiBillingSecrets.length}: ${missingBilling.join(', ')}`,
  });
  return {
    checks,
    iosReady: bundleOk && envOk && iosCredsOk,
    androidReady: snapshot.identity !== null && envOk && androidCredsOk,
    deepLinksReady: missingLinkVars.length === 0,
    billingReady: missingBilling.length === 0,
  };
}

export function formatReadinessReport(report: ReadinessReport): string {
  const icon: Record<CheckStatus, string> = {
    ok: '[OK]  ',
    missing: '[TODO]',
    warn: '[OPT] ',
  };
  const lines = report.checks.map(
    (check) => `${icon[check.status]} ${check.label}: ${check.detail}`
  );
  lines.push('');
  lines.push(
    `TestFlight Internal ready:    ${report.iosReady ? 'YES' : 'NO (run bun run mobile:setup --ios)'}`
  );
  lines.push(
    `Play Internal Testing ready:  ${report.androidReady ? 'YES' : 'NO (run bun run mobile:setup --android)'}`
  );
  return lines.join('\n');
}
