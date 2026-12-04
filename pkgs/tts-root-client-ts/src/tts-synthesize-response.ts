import type { TtsSynthesizeResponse } from '@pkgs/tts-root-shared-ts/tts-types';

export function isTtsSynthesizeResponse(
  value: unknown
): value is TtsSynthesizeResponse {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'url' in value &&
    typeof value.url === 'string' &&
    'hash' in value &&
    typeof value.hash === 'string' &&
    'contentType' in value &&
    typeof value.contentType === 'string' &&
    'cached' in value &&
    typeof value.cached === 'boolean'
  );
}
