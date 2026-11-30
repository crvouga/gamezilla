import { isHttpAbortError } from '@pkgs/http-client-shared-ts/errors';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { recordExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { requestOutcome } from './experience-rules';

/** Telemetry uploads are how the measurements leave; they are not measured. */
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

/**
 * Count every request this device makes to the app's own API (`apiOrigin`)
 * as answered or not, as the device sees it. `online` says whether the device
 * thinks it has a connection; a request that fails while it does not is not
 * counted, nor is one its caller gave up.
 */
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
