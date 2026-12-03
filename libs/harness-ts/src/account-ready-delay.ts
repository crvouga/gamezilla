import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import type { Timers } from '@pkgs/clock-shared-ts/types';

import { requestPath } from './http-request';

const IDENTITY_REFRESH_PATH = '/api/identity/refresh';

export type HarnessAccountReadyDelays = {
  readonly set: (clientId: string, delayMs: number) => void;
  readonly wait: (
    clientId: string,
    token: string,
    timers: Timers
  ) => Promise<void>;
};

export function createHarnessAccountReadyDelays(): HarnessAccountReadyDelays {
  const delays = new Map<string, number>();
  const ready = new Map<string, Map<string, Promise<void>>>();
  return {
    set: (clientId, delayMs) => {
      ready.delete(clientId);
      if (delayMs > 0) delays.set(clientId, delayMs);
      else delays.delete(clientId);
    },
    wait: (clientId, token, timers) => {
      const delayMs = delays.get(clientId) ?? 0;
      if (delayMs === 0) return Promise.resolve();
      let accounts = ready.get(clientId);
      if (accounts === undefined) {
        accounts = new Map();
        ready.set(clientId, accounts);
      }
      let pending = accounts.get(token);
      if (pending === undefined) {
        pending = new Promise<void>((resolve) => {
          timers.setTimeout(resolve, delayMs);
        });
        accounts.set(token, pending);
      }
      return pending;
    },
  };
}

export function accountReadyDelayFetch(args: {
  readonly delays: HarnessAccountReadyDelays;
  readonly clientId: string;
  readonly timers: Timers;
  readonly inner: ServerHttp;
}): ServerHttp {
  const { delays, clientId, timers, inner } = args;
  return async (input, init) => {
    if (requestPath(input).endsWith(IDENTITY_REFRESH_PATH)) {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined)
      );
      await delays.wait(clientId, headers.get('authorization') ?? '', timers);
    }
    return inner(input, init);
  };
}
