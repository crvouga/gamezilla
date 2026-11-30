import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { SessionCapabilityStore } from '@libs/auth-shared-ts/session-capability';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { useSecureStorageStore } from '@pkgs/secure-storage-root-client-ts/solid';
import { writeSecureStorageItem } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { useAuthClientPort } from './auth-client-provider';
import { useSignOutIntent } from './sign-out-intent';

export function useSignOut(): () => Promise<void> {
  const log = useLogger('auth-sign-out');
  const port = useAuthClientPort();
  const store = useSecureStorageStore();
  const intent = useSignOutIntent();
  const createId = useCreateId();

  return async () => {
    intent.expect();
    await Promise.all([
      writeSecureStorageItem(store, LAST_LOCAL_ACCOUNT_ID_KEY, createId()),
      new SessionCapabilityStore(store).clear(),
    ]);
    try {
      await port.signOut();
    } catch (err) {
      log.warn('Hosted sign-out failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}
