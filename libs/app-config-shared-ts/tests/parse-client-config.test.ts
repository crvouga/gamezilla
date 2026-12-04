import { describe, expect, test } from 'bun:test';
import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import {
  DEFAULT_CLIENT_RUNTIME_CONFIG,
  parseClientConfigRows,
} from '@libs/app-config-shared-ts/parse-client-config';

describe('parseClientConfigRows', () => {
  test('defaults when empty', () => {
    expect(parseClientConfigRows([])).toEqual(DEFAULT_CLIENT_RUNTIME_CONFIG);
  });

  test('parses flat capability and google keys', () => {
    const config = parseClientConfigRows([
      {
        id: ClientConfigKey.googleEnabled,
        value: true,
        deleted_at: null,
      },
      {
        id: ClientConfigKey.googleWebClientId,
        value: 'abc.apps.googleusercontent.com',
        deleted_at: null,
      },
      {
        id: ClientConfigKey.billingEnabled,
        value: false,
        deleted_at: null,
      },
    ]);
    expect(config.google_enabled).toBe(true);
    expect(config.google_web_client_id).toBe('abc.apps.googleusercontent.com');
    expect(config.billing_enabled).toBe(false);
    expect(config.tts_enabled).toBe(false);
  });

  test('coerces SQLite integer booleans and JSON string values', () => {
    const config = parseClientConfigRows([
      {
        id: ClientConfigKey.googleEnabled,
        value: 1,
        deleted_at: null,
      },
      {
        id: ClientConfigKey.googleWebClientId,
        value: '"abc.apps.googleusercontent.com"',
        deleted_at: null,
      },
      {
        id: ClientConfigKey.llmEnabled,
        value: 0,
        deleted_at: null,
      },
    ]);
    expect(config.google_enabled).toBe(true);
    expect(config.google_web_client_id).toBe('abc.apps.googleusercontent.com');
    expect(config.llm_enabled).toBe(false);
  });
});

describe('parseClientConfigRows row liveness', () => {
  test('treats omitted deleted_at as live (null → undefined)', () => {
    const config = parseClientConfigRows([
      {
        id: ClientConfigKey.googleEnabled,
        value: 'true',
      },
    ]);
    expect(config.google_enabled).toBe(true);
  });

  test('ignores soft-deleted rows', () => {
    const config = parseClientConfigRows([
      {
        id: ClientConfigKey.googleEnabled,
        value: true,
        deleted_at: '2020-01-01T00:00:00.000Z',
      },
      {
        id: ClientConfigKey.googleWebClientId,
        value: 'x',
        deleted_at: '2020-01-01T00:00:00.000Z',
      },
    ]);
    expect(config.google_enabled).toBe(false);
    expect(config.google_web_client_id).toBeNull();
  });
});

describe('parseClientConfigRows live-update address', () => {
  test('parses the live-update address', () => {
    const config = parseClientConfigRows([
      {
        id: ClientConfigKey.pubsubUrl,
        value: 'ws://127.0.0.1:8787/api/pubsub',
        deleted_at: null,
      },
    ]);
    expect(config.pubsub_url).toBe('ws://127.0.0.1:8787/api/pubsub');
  });
});
