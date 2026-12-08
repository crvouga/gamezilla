import { reportAppUsable } from '@libs/app-env-client-ts/browser-boundaries';
import {
  useClientEnv,
  useSyncEnginePool,
} from '@libs/app-env-client-ts/client-env-context';
import { GlobalMenuIdentityRoot } from '@libs/app-env-client-ts/global-menu-identity-context';
import { i18n } from '@libs/app-root-shared-ts/i18n-boot';
import { openAppAt } from '@libs/app-root-shared-ts/reload-app';
import { DeferredFallback } from '@pkgs/async-root-client-ts/deferred-component';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { OriginAvailabilityProvider } from '@pkgs/http-client-client-ts/solid';
import type { OriginAvailability } from '@pkgs/http-client-shared-ts/origin-availability';
import { ScreenQueryOpening } from '@pkgs/sync-engine-client-ts/screen-query-opening';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import { AppFrameChromeProvider } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { AppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { useNavigate } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createSignal, Loading, onCleanup, onSettled, Show } from 'solid-js';
import { AppBarHost, SpaceBarDestinations } from './app-bar-host';
import { AppHeaderGlobalMenu } from './app-header-global-menu';
import { AppProvidersOuter, AppProvidersSession } from './app-providers';
import { useAppSubs } from './app-subs-context';
import { AppThemeProvider } from './app-theme-provider';
import { BootLoadingShell } from './boot-loading-shell';
import { OpeningContent, useBrowserOpening } from './browser-opening';
import { ConnectionNotice } from './connection-notice';
import { EmbeddedHrefPersistence } from './embedded-href-persistence';
import { originAvailabilityFor } from './origin-availability-for-env';
import { installLongTaskPerfAssertion } from './perf-assertions';
import { RootErrorBoundary } from './root-error-boundary';
import { ScreenExperience } from './screen-experience';
import { SyncStatusRoot } from './sync-status-context';
import { PersistentTabDeck } from './tabs-layout';
import { WorkOfflineStatus } from './work-offline-status';

export type ProductAppProps = {
  /** Multi-App product-harness: in-memory router, no document-level shortcuts. */
  readonly embedded: boolean;
  /** Router outlet. */
  readonly children: JSX.Element;
};

const ENGLISH_MESSAGES = deferredModule(
  () => import('@libs/app-root-shared-ts/en-messages')
);

function AppStatus(): JSX.Element {
  return (
    <StackHorizontal align="center" gap="sm">
      <WorkOfflineStatus />
      <ConnectionNotice />
    </StackHorizontal>
  );
}

function PrefetchAfterOpening(props: {
  readonly embedded: boolean;
  readonly onOpened: () => void;
}): JSX.Element {
  const subs = useAppSubs();
  const pool = useSyncEnginePool();
  const opening = useBrowserOpening();
  let disposeLongTasks: (() => void) | null = null;
  onCleanup(() => {
    disposeLongTasks?.();
    disposeLongTasks = null;
  });
  onSettled(() => {
    const start = (): void => {
      props.onOpened();
      if (!props.embedded) {
        disposeLongTasks ??= installLongTaskPerfAssertion();
      }
      reportAppUsable();
      void ENGLISH_MESSAGES.load().then(({ messages }) =>
        i18n.load('en', messages)
      );
      void pool.mutationRegistry().catch(() => undefined);
      void subs.prefetch();
    };
    if (opening === null) start();
    else opening.afterReveal(start);
  });
  return null;
}

function createGoToSpaces(
  embedded: () => boolean,
  isOnline: () => boolean,
  navigate: ReturnType<typeof useNavigate>
): (reset: () => void) => void {
  return (reset) => {
    if (!embedded() && isOnline()) {
      openAppAt('/');
      return;
    }
    navigate('/');
    reset();
  };
}

function useOriginAvailabilityLifecycle(
  availability: OriginAvailability
): void {
  onSettled(() => {
    availability.start();
    return () => availability.stop();
  });
}

function ProductAppBody(
  props: ProductAppProps & {
    readonly openingActive: () => boolean;
    readonly onOpened: () => void;
  }
): JSX.Element {
  const subs = useAppSubs();
  return (
    <AppProvidersOuter embedded={props.embedded}>
      <Show when={props.embedded}>
        <EmbeddedHrefPersistence />
      </Show>
      <SyncStatusRoot>
        <GlobalMenuIdentityRoot>
          <subs.Chrome>
            <AppFrameChromeProvider
              screenNavigation
              globalStatus={<AppStatus />}
              notifications={<SpaceBarDestinations />}
              globalTrailing={
                <StackHorizontal align="center" gap="sm">
                  <AppStatus />
                  <AppHeaderGlobalMenu />
                </StackHorizontal>
              }
            >
              <AppFrame header={<AppBarHost />}>
                <AppProvidersSession>
                  <Loading fallback={<BootLoadingShell />}>
                    <OpeningContent>
                      <PrefetchAfterOpening
                        embedded={props.embedded}
                        onOpened={props.onOpened}
                      />
                      <DeferredFallback value={() => <BootLoadingShell />}>
                        <PersistentTabDeck
                          prewarmReady={() =>
                            !props.openingActive() && !props.embedded
                          }
                        >
                          {props.children}
                        </PersistentTabDeck>
                      </DeferredFallback>
                    </OpeningContent>
                  </Loading>
                </AppProvidersSession>
              </AppFrame>
            </AppFrameChromeProvider>
          </subs.Chrome>
        </GlobalMenuIdentityRoot>
      </SyncStatusRoot>
    </AppProvidersOuter>
  );
}

export function ProductApp(props: ProductAppProps): JSX.Element {
  const env = useClientEnv();
  const availability = originAvailabilityFor(env);
  const goToSpaces = createGoToSpaces(
    () => props.embedded,
    () => env.lifecycle.isOnline(),
    useNavigate()
  );
  const [openingActive, setOpeningActive] = createSignal(true);
  useOriginAvailabilityLifecycle(availability);
  return (
    <OriginAvailabilityProvider value={availability}>
      <AppThemeProvider kv={env.kv} motion={env.motion}>
        <RootErrorBoundary
          copyError={env.clipboard.writeText}
          goToSpaces={goToSpaces}
        >
          <AppRouterProvider documentHistory={!props.embedded}>
            <Show when={!props.embedded}>
              <ScreenExperience />
            </Show>
            <ProductAppBody
              embedded={props.embedded}
              openingActive={openingActive}
              onOpened={() => setOpeningActive(false)}
            >
              <ScreenQueryOpening
                value={() => (openingActive() ? env.timers : null)}
              >
                {props.children}
              </ScreenQueryOpening>
            </ProductAppBody>
          </AppRouterProvider>
        </RootErrorBoundary>
      </AppThemeProvider>
    </OriginAvailabilityProvider>
  );
}
