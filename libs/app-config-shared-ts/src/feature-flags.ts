export type FeatureFlagDefinition = {
  readonly key: string;
  readonly defaultEnabled: boolean;
  readonly description: string;
  readonly owner: string;
  readonly rolloutPercentage: number;
  readonly killed: boolean;
  readonly allowSubjects?: readonly string[];
  readonly expiresOn?: string;
};

export type FeatureFlagOverrides = Readonly<Record<string, boolean>>;

export type FeatureFlagContext = {
  readonly subjectId?: string | null;
  readonly overrides?: FeatureFlagOverrides;
};

export type FeatureFlagReason =
  | 'unknown'
  | 'killed'
  | 'override'
  | 'allowlist'
  | 'rollout'
  | 'default';

export type FeatureFlagEvaluation = {
  readonly key: string;
  readonly enabled: boolean;
  readonly reason: FeatureFlagReason;
};

export const FEATURE_FLAGS = {
  staged_canary_diagnostics: {
    key: 'staged_canary_diagnostics',
    defaultEnabled: false,
    description:
      'Expose staged canary health diagnostics on runtime telemetry surfaces.',
    owner: 'platform',
    rolloutPercentage: 0,
    killed: false,
  },
  experimental_match_replay_hud: {
    key: 'experimental_match_replay_hud',
    defaultEnabled: false,
    description: 'Enable experimental post-match turn timeline HUD controls.',
    owner: 'gameplay',
    rolloutPercentage: 0,
    killed: false,
  },
} as const satisfies Readonly<Record<string, FeatureFlagDefinition>>;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

export function parseFlagRecord(value: unknown): FeatureFlagOverrides {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const parsed: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    const trimmed = key.trim();
    if (trimmed.length > 0 && typeof entry === 'boolean') {
      parsed[trimmed] = entry;
    }
  }
  return parsed;
}

export function parseFeatureFlagOverrides(raw: unknown): FeatureFlagOverrides {
  let value = raw;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return {};
    try {
      value = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  return parseFlagRecord(value);
}

export function bucketPercentage(flagKey: string, subjectId: string): number {
  const input = `${flagKey}:${subjectId}`;
  let hash = 2_166_136_261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0) % 100;
}

function isAllowlisted(
  flag: FeatureFlagDefinition,
  subjectId: string
): boolean {
  return (
    subjectId.length > 0 && (flag.allowSubjects?.includes(subjectId) ?? false)
  );
}

function evaluateRollout(
  flag: FeatureFlagDefinition,
  key: string,
  subjectId: string
): FeatureFlagEvaluation {
  if (flag.rolloutPercentage <= 0) {
    return { key, enabled: flag.defaultEnabled, reason: 'default' };
  }
  if (flag.rolloutPercentage >= 100) {
    return { key, enabled: true, reason: 'rollout' };
  }
  if (subjectId.length === 0) {
    return { key, enabled: false, reason: 'rollout' };
  }
  return {
    key,
    enabled: bucketPercentage(key, subjectId) < flag.rolloutPercentage,
    reason: 'rollout',
  };
}

export function evaluateFeatureFlag(
  key: string,
  context: FeatureFlagContext = {},
  registry: Readonly<Record<string, FeatureFlagDefinition>> = FEATURE_FLAGS
): FeatureFlagEvaluation {
  const flag = registry[key];
  if (flag === undefined) {
    return { key, enabled: false, reason: 'unknown' };
  }
  const override = context.overrides?.[key];
  if (flag.killed || override === false) {
    return { key, enabled: false, reason: 'killed' };
  }
  if (override === true) {
    return { key, enabled: true, reason: 'override' };
  }
  const subjectId = context.subjectId?.trim() ?? '';
  if (isAllowlisted(flag, subjectId)) {
    return { key, enabled: true, reason: 'allowlist' };
  }
  return evaluateRollout(flag, key, subjectId);
}

export function isFeatureFlagEnabled(
  key: string,
  context: FeatureFlagContext = {},
  registry: Readonly<Record<string, FeatureFlagDefinition>> = FEATURE_FLAGS
): boolean {
  return evaluateFeatureFlag(key, context, registry).enabled;
}

export function evaluateAllFeatureFlags(
  context: FeatureFlagContext = {},
  registry: Readonly<Record<string, FeatureFlagDefinition>> = FEATURE_FLAGS
): Readonly<Record<string, boolean>> {
  const evaluated: Record<string, boolean> = {};
  for (const key of Object.keys(registry)) {
    evaluated[key] = evaluateFeatureFlag(key, context, registry).enabled;
  }
  return evaluated;
}
