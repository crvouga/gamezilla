import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { createHealthOriginAvailability } from '@pkgs/http-client-shared-ts/origin-availability';
import { createOriginAwareFetch } from '@pkgs/http-client-shared-ts/origin-aware-fetch';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';

export function harnessClientServerFetch(args: {
  readonly serverUrl: string;
  readonly fetch: HttpFetch;
  readonly clock: Clock;
  readonly timers: Timers;
}) {
  const availability = createHealthOriginAvailability({
    healthUrl: `${args.serverUrl}/api/health`,
    fetch: args.fetch,
    clock: args.clock,
    timers: args.timers,
  });
  return {
    availability,
    fetch: createOriginAwareFetch({
      fetch: args.fetch,
      availability,
    }),
  };
}
