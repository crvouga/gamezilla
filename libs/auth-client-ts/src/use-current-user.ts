import { BILLING_CUSTOMER_LINK_PREFIX } from '@libs/auth-shared-ts/external-account-providers';
import { parseMetadataEmail } from '@libs/auth-shared-ts/linked-account-providers';
import { resolveMyId } from '@libs/auth-shared-ts/resolve-client-identity';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';
import { useHasAuthSession, useSignInState } from './access-facts';
import { useAuthClientPort } from './auth-client-provider';
import {
  useAccountIdRead,
  useCurrentAccountId,
} from './use-current-account-id';
import { useDeviceId } from './use-device-id';

export type CurrentUser = {
  readonly id: string;
  readonly createdAt: string | null;
  readonly billingCustomerId: string | null;
  readonly isLoading: boolean;
};

type UserRow = {
  readonly created_at: string | null;
};

type BillingLinkRow = {
  readonly external_id: string | null;
};

type ExternalAccountRow = {
  readonly metadata: unknown;
};

export type SessionAccountEmail = {
  readonly email: Accessor<string | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useCurrentUser(): CurrentUser {
  const account = useAccountIdRead();
  const userId = useMyId();
  const userRows = createQuery(
    () => sql<UserRow>`
    SELECT created_at
    FROM auth_users
    WHERE id = ${userId()}
  `
  );
  const userRow = createMemo(() => userRows.rows()[0] ?? null);
  const billingRows = createQuery(
    () => sql<BillingLinkRow>`
    SELECT external_id
    FROM auth_external_accounts
    WHERE user_id = ${userId()}
      AND provider LIKE ${`${BILLING_CUSTOMER_LINK_PREFIX}%`}
    ORDER BY updated_at DESC
  `
  );
  const billingRow = createMemo(() => billingRows.rows()[0] ?? null);

  return {
    get id() {
      return userId();
    },
    get createdAt() {
      return userRow()?.created_at ?? null;
    },
    get billingCustomerId() {
      return billingRow()?.external_id ?? null;
    },
    get isLoading() {
      return (
        !account.isHydrated() || userRows.isLoading() || billingRows.isLoading()
      );
    },
  };
}

export function useMyId(): Accessor<string> {
  const accountId = useCurrentAccountId();
  return createMemo(() => resolveMyId(accountId()));
}

export function useMyAccountId(): Accessor<string | null> {
  return useCurrentAccountId();
}

export function useMyDeviceId(): Accessor<string> {
  const id = useDeviceId();
  return createMemo(() => id() ?? '');
}

export function useSessionAccountEmail(): SessionAccountEmail {
  const hasSession = useHasAuthSession();
  const signInState = useSignInState();
  const userId = useMyId();
  const provider = useAuthClientPort().provider;
  const watchId = createMemo(() =>
    hasSession() && userId().length > 0 ? userId() : ''
  );
  const { rows, isLoading } = createQuery(
    () => sql<ExternalAccountRow>`
    SELECT metadata
    FROM auth_external_accounts
    WHERE user_id = ${watchId()}
      AND provider = ${provider}
    LIMIT 1
  `
  );
  const email = createMemo(() => {
    const current = rows()[0] ?? null;
    if (current === null) return null;
    return parseMetadataEmail(current.metadata);
  });
  return {
    email,
    isLoading: () => signInState() === null || isLoading(),
  };
}
