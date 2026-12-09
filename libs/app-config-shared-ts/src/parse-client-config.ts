import { DEFAULT_BILLING_GRACE_PERIOD_MS } from './client-config-defaults';
import { ClientConfigKey } from './client-config-keys';
import {
  type FeatureFlagOverrides,
  parseFeatureFlagOverrides,
} from './feature-flags';

export type ClientConfigDbRow = {
  readonly id: string;
  readonly value: unknown;
  readonly deleted_at: string | null;
};

export type ClientConfigDbRowInput = Omit<ClientConfigDbRow, 'deleted_at'> & {
  readonly deleted_at?: string | null;
};

export type ClientRuntimeConfig = {
  readonly google_enabled: boolean;
  readonly apple_enabled: boolean;
  readonly google_web_client_id: string | null;
  readonly billing_enabled: boolean;
  readonly tts_enabled: boolean;
  readonly llm_enabled: boolean;
  readonly pubsub_url: string | null;
  readonly billing_grace_period_ms: number;
  readonly feature_flags: FeatureFlagOverrides;
};

export const DEFAULT_CLIENT_RUNTIME_CONFIG: ClientRuntimeConfig = {
  google_enabled: false,
  apple_enabled: false,
  google_web_client_id: null,
  billing_enabled: false,
  tts_enabled: false,
  llm_enabled: false,
  pubsub_url: null,
  billing_grace_period_ms: DEFAULT_BILLING_GRACE_PERIOD_MS,
  feature_flags: {},
};

function readBoolean(raw: unknown): boolean {
  return (
    raw === true || raw === 1 || raw === '1' || raw === 't' || raw === 'true'
  );
}

function isLiveRow(row: ClientConfigDbRowInput): boolean {
  return row.deleted_at == null;
}

function coerceJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed === 'null') return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

function liveValue(
  byId: Map<string, ClientConfigDbRowInput>,
  id: string
): unknown | undefined {
  const row = byId.get(id);
  if (row === undefined || !isLiveRow(row)) return undefined;
  return coerceJsonValue(row.value);
}

function parseBool(raw: unknown | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  return readBoolean(raw);
}

function parseNullableString(raw: unknown | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseGracePeriodMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
  return DEFAULT_BILLING_GRACE_PERIOD_MS;
}

export function parseClientConfigRows(
  rows: readonly ClientConfigDbRowInput[]
): ClientRuntimeConfig {
  const byId = new Map<string, ClientConfigDbRowInput>();
  for (const row of rows) {
    if (typeof row.id !== 'string' || row.id.length === 0) continue;
    byId.set(row.id, row);
  }

  return {
    google_enabled: parseBool(
      liveValue(byId, ClientConfigKey.googleEnabled),
      false
    ),
    apple_enabled: parseBool(
      liveValue(byId, ClientConfigKey.appleEnabled),
      false
    ),
    google_web_client_id: parseNullableString(
      liveValue(byId, ClientConfigKey.googleWebClientId)
    ),
    billing_enabled: parseBool(
      liveValue(byId, ClientConfigKey.billingEnabled),
      false
    ),
    tts_enabled: parseBool(liveValue(byId, ClientConfigKey.ttsEnabled), false),
    llm_enabled: parseBool(liveValue(byId, ClientConfigKey.llmEnabled), false),
    pubsub_url: parseNullableString(liveValue(byId, ClientConfigKey.pubsubUrl)),
    billing_grace_period_ms: parseGracePeriodMs(
      liveValue(byId, ClientConfigKey.billingGracePeriodMs)
    ),
    feature_flags: parseFeatureFlagOverrides(
      liveValue(byId, ClientConfigKey.featureFlags)
    ),
  };
}
