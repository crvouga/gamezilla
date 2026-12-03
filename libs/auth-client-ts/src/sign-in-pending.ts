import { SIGN_IN_PENDING_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import type { SignInPending } from '@libs/auth-shared-ts/sign-in-pending-parse';
import { parseSignInPending } from '@libs/auth-shared-ts/sign-in-pending-parse';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { createSecureStorageItem } from '@pkgs/secure-storage-root-client-ts/solid';
import { type Accessor, createMemo } from 'solid-js';

export function useSignInPending(): {
  pending: Accessor<SignInPending | null>;
  isHydrated: Accessor<boolean>;
} {
  const clock = useClock();
  const item = createSecureStorageItem(SIGN_IN_PENDING_KEY);
  const pending = createMemo(() =>
    parseSignInPending(item.value(), () => clock.now())
  );
  return { pending, isHydrated: item.isHydrated };
}
