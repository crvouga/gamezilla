import { SESSION_TOKEN_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import {
  resolveIsSignedIn,
  resolveMyId,
} from '@libs/auth-shared-ts/resolve-client-identity';
import { resolveHasAuthSession } from '@libs/auth-shared-ts/session-capability';
import { createSecureStorageItem } from '@pkgs/secure-storage-root-client-ts/solid';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';
import { useAccountIdRead } from './use-current-account-id';

function readIsAnonFlag(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 't';
}

export function useIsSignedIn(): Accessor<boolean> {
  const state = useSignInState();
  return () => state() === true;
}

export function useSignInState(): Accessor<boolean | null> {
  const account = useAccountIdRead();
  const token = createSecureStorageItem(SESSION_TOKEN_KEY);
  const anon = useAnonState();
  return createMemo(() => {
    const isAnon = anon();
    if (isAnon === null) return null;
    return resolveIsSignedIn(account.value(), token.value() || null, isAnon);
  });
}

export function useHasAuthSession(): Accessor<boolean> {
  const item = createSecureStorageItem(SESSION_TOKEN_KEY);
  return createMemo(() => {
    const value = item.value();
    const token = typeof value === 'string' && value.length > 0 ? value : null;
    return resolveHasAuthSession({
      storageHydrated: item.isHydrated(),
      sessionToken: token,
    });
  });
}

export function useIsAnon(): Accessor<boolean> {
  const anon = useAnonState();
  return () => anon() !== false;
}

export function useAnonState(): Accessor<boolean | null> {
  const account = useAccountIdRead();
  const token = createSecureStorageItem(SESSION_TOKEN_KEY);
  const hasSession = useHasAuthSession();
  const myId = createMemo(() => resolveMyId(account.value()));
  const { rows, isLoading } = createQuery(
    () => sql<{ is_anon: number | boolean | null }>`
    SELECT is_anon
    FROM auth_users
    WHERE id = ${myId()}
  `
  );
  return createMemo(() => {
    if (!account.isHydrated() || !token.isHydrated()) return null;
    if (hasSession()) return false;
    if (myId().length === 0) return true;
    if (isLoading()) return null;
    const current = rows()[0] ?? null;
    if (current === null) return true;
    return readIsAnonFlag(current.is_anon);
  });
}
