import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';

function readString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function readOptionalString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function readTrimmedNullableString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

const deviceNs = createAttrNamespace('device');

export const DEVICE_ENTITY_TYPE = deviceNs.prefix;

export const DeviceAttr = {
  id: deviceNs.text('id', readString).indexed(),
  createdAt: deviceNs.timestampOrNull('created-at', readTrimmedNullableString),
  platform: deviceNs.textOrNull('platform', readTrimmedNullableString),
  osName: deviceNs.textOrNull('os-name', readTrimmedNullableString),
  osVersion: deviceNs.textOrNull('os-version', readTrimmedNullableString),
  deviceModelName: deviceNs.textOrNull(
    'device-model-name',
    readTrimmedNullableString
  ),
  deviceBrand: deviceNs.textOrNull('device-brand', readTrimmedNullableString),
  deviceName: deviceNs.textOrNull('device-name', readTrimmedNullableString),
  appVersion: deviceNs.textOrNull('app-version', readTrimmedNullableString),
  appBuildNumber: deviceNs.textOrNull(
    'app-build-number',
    readTrimmedNullableString
  ),
  userAgent: deviceNs.textOrNull('user-agent', readTrimmedNullableString),
  firstSeenAt: deviceNs.timestampOrNull(
    'first-seen-at',
    readTrimmedNullableString
  ),
  lastSeenAt: deviceNs.timestampOrNull(
    'last-seen-at',
    readTrimmedNullableString
  ),
} as const;

const accountNs = createAttrNamespace('account');

export const ACCOUNT_ENTITY_TYPE = accountNs.prefix;

export const AccountAttr = {
  id: accountNs.text('id', readString).indexed(),
  createdAt: accountNs.timestamp('created-at', readString),
  billingCustomerId: accountNs.textOrNull(
    'billing-customer-id',
    readOptionalString
  ),
} as const;

const accountProviderNs = createAttrNamespace('account', 'provider');

export const ACCOUNT_PROVIDER_ENTITY_TYPE = accountProviderNs.prefix;

export const AccountProviderAttr = {
  accountId: accountProviderNs.text('account-id', readString).indexed(),
  provider: accountProviderNs
    .textOrNull('provider', readTrimmedNullableString)
    .indexed(),
  providerUserId: accountProviderNs
    .textOrNull('provider-user-id', readTrimmedNullableString)
    .indexed(),
  email: accountProviderNs.emailOrNull('email', readTrimmedNullableString),
  linkedAt: accountProviderNs.timestampOrNull(
    'linked-at',
    readTrimmedNullableString
  ),
} as const;

const accountSessionNs = createAttrNamespace('account', 'session');

export const ACCOUNT_SESSION_ENTITY_TYPE = accountSessionNs.prefix;
export const AccountSessionAttr = {
  deviceId: accountSessionNs.text('device-id', readString).indexed(),
  accountId: accountSessionNs.text('account-id', readString).indexed(),
  token: accountSessionNs.text('token', readString),
  expiresAt: accountSessionNs.timestampOrNull(
    'expires-at',
    readTrimmedNullableString
  ),
  createdAt: accountSessionNs.timestampOrNull(
    'created-at',
    readTrimmedNullableString
  ),
} as const;

export const GOOGLE_PROVIDER = 'google' as const;
