import { assertJsonValue, canonicalJsonStringify } from './json';

export function fingerprint(value: unknown): string {
  return canonicalJsonStringify(assertJsonValue(value));
}
