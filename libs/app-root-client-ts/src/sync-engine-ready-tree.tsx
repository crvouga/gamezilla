import { exposeMutationsForTests } from '@libs/app-root-shared-ts/test-mutations';
import { AuthModalsProviderCore } from '@libs/auth-client-ts/auth-modals-context';
import { AuthSyncBridge } from '@libs/auth-client-ts/auth-sync-bridge';
import { MutationClientProvider } from '@libs/auth-client-ts/mutation-client-provider';
import { useSignedOutNotice } from '@libs/auth-client-ts/signed-out-notice';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { SqlClientProvider } from '@pkgs/sql-client-root-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import {
  SyncEnginePaintGateProvider,
  SyncEngineProvider,
  useSyncEngine,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { Show, untrack } from 'solid-js';
import { AppClientConfig } from './app-client-config';
import { AppSignInCapabilities } from './app-sign-in-capabilities';
import { useAppSubs } from './app-subs-context';
import { AppUiProvider } from './app-ui-provider';
import type { ReadySyncEngine } from './create-sync-engine-boot-state';
import { DeviceEntityBootstrap } from './device-bootstrap';
import { useAppHost } from './embedded-app-context';
import { SyncLocalDataActions } from './local-data-actions';
import { SyncStatusLiveBridge } from './sync-status-context';

const DeferredSignInModal = deferredComponent(
  () => import('@libs/auth-client-ts/sign-in-modal'),
  'SignInModal',
  { fallback: () => null }
);
const DeferredSignOutConfirmationModal = deferredComponent(
  () => import('@libs/auth-client-ts/sign-out-confirmation-modal'),
  'SignOutConfirmationModal',
  { fallback: () => null }
);
const DeferredSignedOutNoticeBanner = deferredComponent(
  () => import('@libs/auth-client-ts/signed-out-notice-banner'),
  'SignedOutNoticeBanner',
  { fallback: () => null }
);

function SignedOutNoticeBannerGate(): JSX.Element {
  const { notice } = useSignedOutNotice();
  return (
    <Show when={notice() !== null}>
      <DeferredSignedOutNoticeBanner />
    </Show>
  );
}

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
  const host = useAppHost();
  const client = useMutationClient();
  const ready = untrack(() => props.ready);
  if (host.documentHistory) {
    exposeMutationsForTests(
      client.mutate,
      ready.registry ?? ready.loadRegistry ?? (() => Promise.resolve({}))
    );
  }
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
                    <AuthModalsProviderCore
                      signInModal={DeferredSignInModal}
                      signOutModal={DeferredSignOutConfirmationModal}
                    >
                      <SignedOutNoticeBannerGate />
                      <AppClientConfig>
                        <SessionSubProviders>
                          {props.children}
                        </SessionSubProviders>
                      </AppClientConfig>
                    </AuthModalsProviderCore>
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
