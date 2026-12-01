import type { BearerTokenStore } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { apiUrl, postJson } from './auth-client-http';

export const SIGN_OUT_UNCONFIRMED_ERROR =
  'The server has not confirmed the sign-out yet; it is sent again until it does.';

export const SIGN_OUT_RETRY_DELAYS_MS = [5_000, 30_000, 120_000, 300_000];

export type SignOutRevocations = {
  readonly flush: () => Promise<void>;
};

function revocationSettled(status: number): boolean {
  return (status >= 200 && status < 300) || status === 401 || status === 403;
}

export function createSignOutRevocations(args: {
  readonly fetch: HttpFetch;
  readonly baseURL: string;
  readonly timers: Timers;
  readonly bearerStore: BearerTokenStore;
}): SignOutRevocations {
  let running: Promise<void> | null = null;
  let retryArmed = false;
  let failedRounds = 0;

  const revoke = async (token: string): Promise<boolean> => {
    try {
      const res = await postJson(
        args.fetch,
        apiUrl(args.baseURL, '/auth/sign-out'),
        {},
        token
      );
      return revocationSettled(res.status);
    } catch {
      return false;
    }
  };

  const armRetry = (): void => {
    if (retryArmed) return;
    retryArmed = true;
    const delay =
      SIGN_OUT_RETRY_DELAYS_MS[
        Math.min(failedRounds, SIGN_OUT_RETRY_DELAYS_MS.length - 1)
      ] ?? 300_000;
    failedRounds += 1;
    args.timers.setTimeout(() => {
      retryArmed = false;
      void flush();
    }, delay);
  };

  const nextUntried = async (
    failed: ReadonlySet<string>
  ): Promise<string | undefined> =>
    (await args.bearerStore.pendingRevocations()).find(
      (token) => !failed.has(token)
    );

  const flushOnce = async (): Promise<void> => {
    const failed = new Set<string>();
    for (
      let token = await nextUntried(failed);
      token !== undefined;
      token = await nextUntried(failed)
    ) {
      if (await revoke(token)) await args.bearerStore.releaseRevocation(token);
      else failed.add(token);
    }
    if (failed.size === 0) {
      failedRounds = 0;
      return;
    }
    armRetry();
  };

  const flush = (): Promise<void> => {
    running ??= flushOnce().finally(() => {
      running = null;
    });
    return running;
  };

  return { flush };
}
