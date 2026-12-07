import { describe, expect, test } from 'bun:test';
import {
  evaluateMobileReadiness,
  formatReadinessReport,
  type GitHubEnvironmentState,
  MOBILE_RELEASE_SPEC,
  MOBILE_VALIDATORS,
  parseMobileIdentityJson,
  updateIdentityAppleBundleId,
} from './mobile-release-config';

const SAMPLE_IDENTITY = JSON.stringify({
  brand: { name: 'Example', domain: 'example.app' },
  technical: { namespace: 'example' },
  external: {
    appleBundleId: 'local.example.apple-client',
    sourceRepository: 'owner/example',
  },
});

const EMPTY_ENV: GitHubEnvironmentState = {
  exists: false,
  mainOnlyPolicy: false,
  adminsBypass: false,
  variables: new Set(),
  secrets: new Set(),
};

describe('mobile release validators', () => {
  test('apple bundle ID rejects local placeholders and accepts reverse-DNS', () => {
    expect(
      MOBILE_VALIDATORS.appleBundleId('local.example.apple-client')
    ).not.toBeNull();
    expect(MOBILE_VALIDATORS.appleBundleId('not-reverse-dns')).not.toBeNull();
    expect(MOBILE_VALIDATORS.appleBundleId('app.example.mobile')).toBeNull();
  });

  test('apple team, ASC key, issuer UUID, GCP project, and SHA-256 validators', () => {
    expect(MOBILE_VALIDATORS.appleTeamId('AB12CD34EF')).toBeNull();
    expect(MOBILE_VALIDATORS.appleTeamId('short')).not.toBeNull();
    expect(MOBILE_VALIDATORS.ascKeyId('ABC123DEF4')).toBeNull();
    expect(MOBILE_VALIDATORS.ascKeyId('bad-key')).not.toBeNull();
    expect(
      MOBILE_VALIDATORS.ascIssuerId('12345678-1234-4123-8123-123456789abc')
    ).toBeNull();
    expect(MOBILE_VALIDATORS.ascIssuerId('not-a-uuid')).not.toBeNull();
    expect(MOBILE_VALIDATORS.gcpProjectId('example-mobile-play')).toBeNull();
    expect(MOBILE_VALIDATORS.gcpProjectId('UPPER_BAD')).not.toBeNull();
    const validFp = Array.from({ length: 32 }, () => 'AB').join(':');
    expect(MOBILE_VALIDATORS.sha256Fingerprint(validFp)).toBeNull();
    expect(
      MOBILE_VALIDATORS.sha256Fingerprint(`${validFp}, ${validFp}`)
    ).toBeNull();
    expect(MOBILE_VALIDATORS.sha256Fingerprint('AA:BB')).not.toBeNull();
  });

  test('parses and updates PRODUCT_IDENTITY_JSON without dropping fields', () => {
    const parsed = parseMobileIdentityJson(SAMPLE_IDENTITY);
    expect(parsed.androidPackageId).toBe('app.example.mobile');
    expect(parsed.githubOwner).toBe('owner');
    expect(parsed.githubRepo).toBe('example');

    const updated = updateIdentityAppleBundleId(
      SAMPLE_IDENTITY,
      'app.example.mobile'
    );
    expect(parseMobileIdentityJson(updated).appleBundleId).toBe(
      'app.example.mobile'
    );
    expect(() =>
      updateIdentityAppleBundleId(SAMPLE_IDENTITY, 'local.example.client')
    ).toThrow();
  });
});

describe('mobile release readiness evaluation', () => {
  test('reports missing items when credentials and real bundle ID are absent', () => {
    const report = evaluateMobileReadiness({
      identity: parseMobileIdentityJson(SAMPLE_IDENTITY),
      mobileInternal: { ...EMPTY_ENV, exists: true, mainOnlyPolicy: true },
      mobileProduction: EMPTY_ENV,
      production: EMPTY_ENV,
      repoVariables: new Set(),
    });
    expect(report.iosReady).toBe(false);
    expect(report.androidReady).toBe(false);
    expect(formatReadinessReport(report)).toContain(
      'TestFlight Internal ready'
    );
  });

  test('reports ready when bundle ID, environments, and all internal creds exist', () => {
    const readyIdentity = parseMobileIdentityJson(
      updateIdentityAppleBundleId(SAMPLE_IDENTITY, 'app.example.mobile')
    );
    const report = evaluateMobileReadiness({
      identity: readyIdentity,
      mobileInternal: {
        exists: true,
        mainOnlyPolicy: true,
        adminsBypass: false,
        variables: new Set([
          ...MOBILE_RELEASE_SPEC.iosVars,
          ...MOBILE_RELEASE_SPEC.androidVars,
        ]),
        secrets: new Set([
          ...MOBILE_RELEASE_SPEC.iosSecrets,
          ...MOBILE_RELEASE_SPEC.androidSecrets,
        ]),
      },
      mobileProduction: { ...EMPTY_ENV, exists: true, mainOnlyPolicy: true },
      production: EMPTY_ENV,
      repoVariables: new Set(),
    });
    expect(report.iosReady).toBe(true);
    expect(report.androidReady).toBe(true);
  });
});
