// @io-wall-ok platform
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_EXPIRES_AT_KEY,
  SESSION_EXTERNAL_USER_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { ensureAnonAuth } from '@libs/auth-shared-ts/ensure-anon-auth-fetch';
import {
  isUnauthorizedRefreshError,
  refreshAuth,
} from '@libs/auth-shared-ts/refresh-auth-fetch';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type LocalIdentity = {
  readonly deviceId: string;
  readonly userId: string;
  readonly sessionToken: string | null;
};

export type IdentityBootDeps = {
  readonly store: SecureStorageStore;
  readonly createId: CreateId;
  readonly fetchFn: HttpFetch;
  readonly apiUrl: string;
  readonly waitUntilAvailable?:
    | ((signal?: AbortSignal | null) => Promise<void>)
    | undefined;
  readonly log?:
    | { readonly warn: (msg: string, meta?: Record<string, unknown>) => void }
    | undefined;
};

function nonEmpty(value: string | null): string | null {
  return value !== null && value.length > 0 ? value : null;
}

async function ensureStoredId(
  store: SecureStorageStore,
  key: string,
  createId: CreateId
): Promise<{ readonly value: string; readonly minted: boolean }> {
  const stored = await store.hydrate(key);
  const existing = nonEmpty(stored);
  if (existing !== null) return { value: existing, minted: false };
  const minted = createId();
  await store.write(key, minted);
  return { value: minted, minted: true };
}

export type LocalIdentityBoot = LocalIdentity & {
  readonly freshInstall: boolean;
};

export async function bootLocalIdentity(
  deps: Pick<IdentityBootDeps, 'store' | 'createId'>
): Promise<LocalIdentityBoot> {
  const device = await ensureStoredId(deps.store, DEVICE_ID_KEY, deps.createId);
  const storedToken = await deps.store.hydrate(SESSION_TOKEN_KEY);
  const sessionToken = nonEmpty(storedToken);
  const account = await ensureStoredId(
    deps.store,
    LAST_LOCAL_ACCOUNT_ID_KEY,
    deps.createId
  );
  return {
    deviceId: device.value,
    userId: account.value,
    sessionToken,
    freshInstall: account.minted,
  };
}

async function clearSession(store: SecureStorageStore): Promise<void> {
  await store.write(SESSION_TOKEN_KEY, null);
  await store.write(SESSION_EXPIRES_AT_KEY, null);
  await store.write(SESSION_EXTERNAL_USER_ID_KEY, null);
}

function readWebUserAgent(): Record<string, string> {
  const userAgent: unknown =
    typeof navigator === 'undefined' ? undefined : navigator.userAgent;
  return typeof userAgent === 'string' && userAgent.length > 0
    ? { 'device/user_agent': userAgent, 'device/platform': 'web' }
    : { 'device/platform': 'web' };
}

async function reconcileAnon(
  deps: IdentityBootDeps,
  identity: LocalIdentityBoot
): Promise<void> {
  const result = await ensureAnonAuth({
    apiUrl: deps.apiUrl,
    deviceId: identity.deviceId,
    fetchFn: deps.fetchFn,
    userId: identity.userId,
  });
  if (nonEmpty(deps.store.getValue(SESSION_TOKEN_KEY)) !== null) return;
  if (result.userId === identity.userId) return;
  if (!identity.freshInstall) return;
  await deps.store.write(LAST_LOCAL_ACCOUNT_ID_KEY, result.userId);
}

async function reconcileSignedIn(
  deps: IdentityBootDeps,
  identity: LocalIdentityBoot,
  token: string
): Promise<void> {
  try {
    const { accountId } = await refreshAuth({
      apiUrl: deps.apiUrl,
      bearerToken: token,
      deviceId: identity.deviceId,
      fetchFn: deps.fetchFn,
      deviceSnapshot: readWebUserAgent(),
    });
    if (nonEmpty(deps.store.getValue(SESSION_TOKEN_KEY)) !== token) return;
    if (accountId !== deps.store.getValue(LAST_LOCAL_ACCOUNT_ID_KEY)) {
      await deps.store.write(LAST_LOCAL_ACCOUNT_ID_KEY, accountId);
    }
  } catch (error) {
    if (!isUnauthorizedRefreshError(error)) throw error;
    await clearSession(deps.store);
    await reconcileAnon(deps, identity);
  }
}

export async function reconcileIdentityWithServer(
  deps: IdentityBootDeps,
  identity: LocalIdentityBoot
): Promise<void> {
  try {
    await deps.waitUntilAvailable?.();
    if (identity.sessionToken !== null) {
      await reconcileSignedIn(deps, identity, identity.sessionToken);
    } else {
      await reconcileAnon(deps, identity);
    }
  } catch (error) {
    deps.log?.warn('identity reconcile failed; staying local', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
