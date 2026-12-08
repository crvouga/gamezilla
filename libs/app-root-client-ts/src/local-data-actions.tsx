import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { OPFS_WIPE_CHANNEL } from '@libs/app-env-client-ts/open-main-sql-client';
import { SyncLocalDataActionsContext } from '@libs/auth-client-ts/sync-local-data-actions-context';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { SessionCapabilityStore } from '@libs/auth-shared-ts/session-capability';
import { clearWebClientPersistentState } from '@pkgs/browser-client-ts/clear-web-client-state';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { useSecureStorageStore } from '@pkgs/secure-storage-root-client-ts/solid';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { runWebOpfsRecoveryAndReload } from '@pkgs/sql-client-sqlite-web-client-ts/recover-in-process';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';

export type SyncLocalDataDeps = {
  readonly store: SecureStorageStore;
  readonly clearLocalData: () => Promise<void>;
  readonly wipeWebOpfsAndReload: () => Promise<void>;
  readonly resetLocalStorage?: (returnTo?: string) => Promise<void>;
};

export async function clearLocalDatabaseAndReloadWithDeps(
  d: SyncLocalDataDeps
): Promise<void> {
  if (d.resetLocalStorage !== undefined) {
    await d.clearLocalData();
    await new SessionCapabilityStore(d.store).clear();
    await d.store.write(LAST_LOCAL_ACCOUNT_ID_KEY, null);
    await d.resetLocalStorage('/');
    return;
  }
  if (typeof window !== 'undefined') {
    await clearWebClientPersistentState();
  }
  await d.wipeWebOpfsAndReload();
  await d.clearLocalData();
  await new SessionCapabilityStore(d.store).clear();
  await d.store.write(LAST_LOCAL_ACCOUNT_ID_KEY, null);
}

export function SyncLocalDataActions(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const env = useOptionalClientEnv();
  const store = useSecureStorageStore();
  const engine = useSyncEngineInstance();
  const timers = useTimers();
  const log = useLogger('local-data-actions');

  const deps: SyncLocalDataDeps = {
    store,
    clearLocalData: () => engine.clearLocalData(),
    ...(env?.resetLocalStorage === undefined
      ? {}
      : { resetLocalStorage: env.resetLocalStorage }),
    wipeWebOpfsAndReload: () =>
      runWebOpfsRecoveryAndReload({
        timers,
        logger: log,
        wipeChannel: OPFS_WIPE_CHANNEL,
        returnTo: '/',
      }),
  };

  const actions = {
    clearLocalDatabaseAndReload: () =>
      clearLocalDatabaseAndReloadWithDeps(deps),
  };

  return (
    <SyncLocalDataActionsContext value={actions}>
      {props.children}
    </SyncLocalDataActionsContext>
  );
}
