import { assert } from '@pkgs/assert-root-shared-ts/singleton';

export const NOTIFICATIONS_MAX_PAYLOAD_BYTES = 4096;

export function assertBoundedPayload(
  payload: Readonly<Record<string, unknown>> | undefined
): Readonly<Record<string, unknown>> {
  const value = payload ?? {};
  const encoded = JSON.stringify(value);
  assert.ok(
    encoded.length <= NOTIFICATIONS_MAX_PAYLOAD_BYTES,
    `Notifications payload exceeds ${String(NOTIFICATIONS_MAX_PAYLOAD_BYTES)} bytes`
  );
  return value;
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type JsonTextResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false };

function parseJsonText(text: string): JsonTextResult {
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

export function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    const result = parseJsonText(raw);
    return result.ok && isJsonObject(result.value) ? result.value : {};
  }
  return isJsonObject(raw) ? raw : {};
}

export function parseJsonArray(raw: unknown): readonly unknown[] {
  if (typeof raw === 'string') {
    const result = parseJsonText(raw);
    return result.ok && Array.isArray(result.value) ? result.value : [];
  }
  return Array.isArray(raw) ? raw : [];
}
