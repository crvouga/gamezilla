import { isHttpAbortError } from '@pkgs/http-client-shared-ts/errors';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { requestOutcome } from './experience-rules';

const TELEMETRY_PATH = '/api/observability/';

function requestUrl(input: RequestInfo | URL, base: string): URL | null {
  try {
    if (input instanceof URL) return input;
    return new URL(typeof input === 'string' ? input : input.url, base);
  } catch {
    return null;
  }
}

function aborted(input: RequestInfo | URL, init: RequestInit | undefined) {
  if (init?.signal?.aborted === true) return true;
  return typeof Request !== 'undefined' && input instanceof Request
    ? input.signal.aborted
    : false;
}

export function measureApiRequests(
  inner: HttpFetch,
  args: { readonly apiOrigin: string; readonly online: () => boolean }
): HttpFetch {
  return async (input, init) => {
    const url = requestUrl(input, args.apiOrigin);
    const measured =
      url !== null &&
      url.origin === args.apiOrigin &&
      !url.pathname.startsWith(TELEMETRY_PATH);
    if (!measured) return inner(input, init);
    try {
      const response = await inner(input, init);
      recordExperience(
        'device-request',
        requestOutcome({ kind: 'response', status: response.status }, true)
      );
      return response;
    } catch (error) {
      const outcome = requestOutcome(
        {
          kind: 'failed',
          aborted: isHttpAbortError(error) || aborted(input, init),
        },
        args.online()
      );
      if (outcome !== null) recordExperience('device-request', outcome);
      throw error;
    }
  };
}
