import type { BearerTokenStore } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { apiUrl, postJson } from './auth-client-http';

export const SIGN_OUT_UNCONFIRMED_ERROR =
  'The server has not confirmed the sign-out yet; it is sent again until it does.';

export const SIGN_OUT_RETRY_DELAYS_MS = [5_000, 30_000, 120_000, 300_000];

const LONGEST_RETRY_DELAY_MS = 300_000;
const MAX_REVOCATION_STEPS = 10_000;

export type SignOutRevocations = {
  readonly flush: () => Promise<void>;
};

type RevocationArgs = {
  readonly fetch: HttpFetch;
  readonly baseURL: string;
  readonly timers: Timers;
  readonly bearerStore: BearerTokenStore;
};

function revocationSettled(status: number): boolean {
  return (status >= 200 && status < 300) || status === 401 || status === 403;
}

async function sendRevocation(
  args: Pick<RevocationArgs, 'fetch' | 'baseURL'>,
  token: string
): Promise<boolean> {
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
}

function retryDelayMs(failedRounds: number): number {
  return (
    SIGN_OUT_RETRY_DELAYS_MS[
      Math.min(failedRounds, SIGN_OUT_RETRY_DELAYS_MS.length - 1)
    ] ?? LONGEST_RETRY_DELAY_MS
  );
}

async function nextUntried(
  bearerStore: BearerTokenStore,
  failed: ReadonlySet<string>
): Promise<string | undefined> {
  return (await bearerStore.pendingRevocations()).find(
    (token) => !failed.has(token)
  );
}

export function createSignOutRevocations(
  args: RevocationArgs
): SignOutRevocations {
  let running: Promise<void> | null = null;
  let retryArmed = false;
  let failedRounds = 0;

  const attemptNext = async (failed: Set<string>): Promise<boolean> => {
    const token = await nextUntried(args.bearerStore, failed);
    if (token === undefined) return true;
    if (await sendRevocation(args, token)) {
      await args.bearerStore.releaseRevocation(token);
    } else {
      failed.add(token);
    }
    return false;
  };

  const attemptAll = async (failed: Set<string>): Promise<boolean> => {
    for (let step = 0; step < MAX_REVOCATION_STEPS; step++) {
      if (await attemptNext(failed)) return true;
    }
    return false;
  };

  const armRetry = (): void => {
    if (retryArmed) return;
    retryArmed = true;
    const delay = retryDelayMs(failedRounds);
    failedRounds += 1;
    args.timers.setTimeout(() => {
      retryArmed = false;
      void revocations.flush();
    }, delay);
  };

  const flushOnce = async (): Promise<void> => {
    const failed = new Set<string>();
    const drained = await attemptAll(failed);
    if (drained && failed.size === 0) {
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

  const revocations: SignOutRevocations = { flush };
  return revocations;
}
