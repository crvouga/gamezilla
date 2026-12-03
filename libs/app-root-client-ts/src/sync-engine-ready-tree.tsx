import { exposeMutationsForTests } from '@libs/app-root-shared-ts/test-mutations';
import { AuthModalsProvider } from '@libs/auth-client-ts/auth-modals-provider';
import { AuthSyncBridge } from '@libs/auth-client-ts/auth-sync-bridge';
import { MutationClientProvider } from '@libs/auth-client-ts/mutation-client-provider';
import { SignedOutNoticeBanner } from '@libs/auth-client-ts/signed-out-notice-banner';
import { SqlClientProvider } from '@pkgs/sql-client-root-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import {
  SyncEnginePaintGateProvider,
  SyncEngineProvider,
  useSyncEngine,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';
import { AppClientConfig } from './app-client-config';
import { AppSignInCapabilities } from './app-sign-in-capabilities';
import { useAppSubs } from './app-subs-context';
import { AppUiProvider } from './app-ui-provider';
import type { ReadySyncEngine } from './create-sync-engine-boot-state';
import { DeviceEntityBootstrap } from './device-bootstrap';
import { SyncLocalDataActions } from './local-data-actions';
import { SyncStatusLiveBridge } from './sync-status-context';

function SyncStatusBridge(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useSyncEngine();
  return (
    <SyncStatusLiveBridge status={engine.status}>
      {props.children}
    </SyncStatusLiveBridge>
  );
}

function MutationsTestHook(props: {
  readonly ready: ReadySyncEngine;
}): JSX.Element {
  const client = useMutationClient();
  exposeMutationsForTests(
    client.mutate,
    untrack(() => props.ready.registry)
  );
  return null;
}

function SessionSubProviders(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const subs = useAppSubs();
  return (
    <SyncLocalDataActions>
      <DeviceEntityBootstrap>
        <subs.Session>{props.children}</subs.Session>
      </DeviceEntityBootstrap>
    </SyncLocalDataActions>
  );
}

export type ReadyEngineTreeProps = {
  readonly ready: ReadySyncEngine;
  readonly userId: string;
  readonly deviceId: string;
  readonly paintReady: () => boolean;
  readonly children: JSX.Element;
};

export default function ReadyEngineTree(
  props: ReadyEngineTreeProps
): JSX.Element {
  const ready = untrack(() => props.ready);
  return (
    <SyncEnginePaintGateProvider ready={props.paintReady}>
      <SyncEngineProvider value={ready.engine}>
        <SyncStatusBridge>
          <SqlClientProvider value={ready.engine.db}>
            <AuthSyncBridge>
              <MutationClientProvider
                registry={ready.registry}
                turnGames={ready.turnGames}
              >
                <MutationsTestHook ready={ready} />
                <AppSignInCapabilities>
                  <AppUiProvider>
                    <AuthModalsProvider>
                      <SignedOutNoticeBanner />
                      <AppClientConfig>
                        <SessionSubProviders>
                          {props.children}
                        </SessionSubProviders>
                      </AppClientConfig>
                    </AuthModalsProvider>
                  </AppUiProvider>
                </AppSignInCapabilities>
              </MutationClientProvider>
            </AuthSyncBridge>
          </SqlClientProvider>
        </SyncStatusBridge>
      </SyncEngineProvider>
    </SyncEnginePaintGateProvider>
  );
}
