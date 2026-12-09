export const ClientConfigKey = {
  googleEnabled: 'google_enabled',
  appleEnabled: 'apple_enabled',
  googleWebClientId: 'google_web_client_id',
  billingEnabled: 'billing_enabled',
  ttsEnabled: 'tts_enabled',
  llmEnabled: 'llm_enabled',
  pubsubUrl: 'pubsub_url',
  permissionPolicy: 'permission_policy',
  billingGracePeriodMs: 'billing_grace_period_ms',
  featureFlags: 'feature_flags',
} as const;

export type ClientConfigKeyId =
  (typeof ClientConfigKey)[keyof typeof ClientConfigKey];

export const CLIENT_CONFIG_KEYS: readonly ClientConfigKeyId[] = [
  ClientConfigKey.googleEnabled,
  ClientConfigKey.appleEnabled,
  ClientConfigKey.googleWebClientId,
  ClientConfigKey.billingEnabled,
  ClientConfigKey.ttsEnabled,
  ClientConfigKey.llmEnabled,
  ClientConfigKey.pubsubUrl,
  ClientConfigKey.permissionPolicy,
  ClientConfigKey.billingGracePeriodMs,
  ClientConfigKey.featureFlags,
];
