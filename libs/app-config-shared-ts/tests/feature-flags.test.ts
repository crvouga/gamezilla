import { expect, test } from 'bun:test';
import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import {
  bucketPercentage,
  evaluateAllFeatureFlags,
  evaluateFeatureFlag,
  FEATURE_FLAGS,
  type FeatureFlagDefinition,
  isFeatureFlagEnabled,
  parseFeatureFlagOverrides,
} from '@libs/app-config-shared-ts/feature-flags';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';

function testRegistry(): Readonly<Record<string, FeatureFlagDefinition>> {
  return {
    off_flag: {
      key: 'off_flag',
      defaultEnabled: false,
      description: 'Safe off by default',
      owner: 'platform',
      rolloutPercentage: 0,
      killed: false,
    },
    partial_flag: {
      key: 'partial_flag',
      defaultEnabled: false,
      description: 'Gradual subject rollout',
      owner: 'gameplay',
      rolloutPercentage: 30,
      killed: false,
      allowSubjects: ['vip-user'],
    },
    killed_flag: {
      key: 'killed_flag',
      defaultEnabled: true,
      description: 'Killed in registry',
      owner: 'platform',
      rolloutPercentage: 100,
      killed: true,
      allowSubjects: ['vip-user'],
    },
  };
}

test('registered production flags default closed and unknown flags stay off', () => {
  for (const [key, flag] of Object.entries(FEATURE_FLAGS)) {
    expect(flag.defaultEnabled).toBe(false);
    expect(isFeatureFlagEnabled(key)).toBe(false);
  }
  expect(evaluateFeatureFlag('nonexistent_flag')).toEqual({
    key: 'nonexistent_flag',
    enabled: false,
    reason: 'unknown',
  });
});

test('kill switches beat allowlists, positive overrides, and full rollouts', () => {
  const registry = testRegistry();
  expect(
    evaluateFeatureFlag(
      'killed_flag',
      { subjectId: 'vip-user', overrides: { killed_flag: true } },
      registry
    )
  ).toEqual({ key: 'killed_flag', enabled: false, reason: 'killed' });

  expect(
    evaluateFeatureFlag(
      'partial_flag',
      { subjectId: 'vip-user', overrides: { partial_flag: false } },
      registry
    )
  ).toEqual({ key: 'partial_flag', enabled: false, reason: 'killed' });
});

test('allowlist, overrides, and deterministic percentage buckets work safely', () => {
  const registry = testRegistry();
  expect(
    evaluateFeatureFlag('off_flag', { overrides: { off_flag: true } }, registry)
  ).toEqual({ key: 'off_flag', enabled: true, reason: 'override' });

  expect(
    evaluateFeatureFlag('partial_flag', { subjectId: 'vip-user' }, registry)
  ).toEqual({ key: 'partial_flag', enabled: true, reason: 'allowlist' });

  expect(evaluateFeatureFlag('partial_flag', {}, registry)).toEqual({
    key: 'partial_flag',
    enabled: false,
    reason: 'rollout',
  });

  const sampleSubject = 'player-42';
  const expectedEnabled = bucketPercentage('partial_flag', sampleSubject) < 30;
  expect(
    evaluateFeatureFlag('partial_flag', { subjectId: sampleSubject }, registry)
  ).toEqual({
    key: 'partial_flag',
    enabled: expectedEnabled,
    reason: 'rollout',
  });
  expect(evaluateAllFeatureFlags({}, registry)).toEqual({
    off_flag: false,
    partial_flag: false,
    killed_flag: false,
  });
});

test('parseFeatureFlagOverrides ignores invalid JSON and non-boolean values', () => {
  expect(parseFeatureFlagOverrides('not-json')).toEqual({});
  expect(parseFeatureFlagOverrides('[true]')).toEqual({});
  expect(
    parseFeatureFlagOverrides(
      '{"staged_canary_diagnostics":true,"bad":"yes","":false}'
    )
  ).toEqual({ staged_canary_diagnostics: true });
  const parsed = parseClientConfigRows([
    {
      id: ClientConfigKey.featureFlags,
      value: { staged_canary_diagnostics: true, ignored: 123 },
      deleted_at: null,
    },
  ]);
  expect(parsed.feature_flags).toEqual({ staged_canary_diagnostics: true });
});
