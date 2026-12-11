import {
  reportAppPrefetched,
  reportAppUsable,
} from '@libs/app-env-client-ts/browser-boundaries';
import {
  useClientEnv,
  useSyncEnginePool,
} from '@libs/app-env-client-ts/client-env-context';
import { GlobalMenuIdentityRoot } from '@libs/app-env-client-ts/global-menu-identity-context';
import { i18n } from '@libs/app-root-shared-ts/i18n-boot';
import { areHotAssertsEnabled } from '@pkgs/assert-root-shared-ts/hot-asserts';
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
import { OpeningContent, useOpening } from './browser-opening';
import { ConnectionNotice } from './connection-notice';
import {
  type AppHostCapabilities,
  BROWSER_APP_HOST,
  EMBEDDED_APP_HOST,
} from './embedded-app-context';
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
  /** Optional explicit host capability profile overriding embedded defaults. */
  readonly host?: AppHostCapabilities | undefined;
  /** Router outlet. */
  readonly children: JSX.Element;
};

const LAYOUT_SHIFT = deferredModule(
  () => import('@pkgs/assert-root-shared-ts/layout-shift')
);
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
  readonly installPerfAssertions: boolean;
  readonly onOpened: () => void;
}): JSX.Element {
  const subs = useAppSubs();
  const pool = useSyncEnginePool();
  const opening = useOpening();
  let disposeLongTasks: (() => void) | null = null;
  let disposeLayoutShifts: (() => void) | null = null;
  let disposed = false;
  onCleanup(() => {
    disposeLongTasks?.();
    disposeLongTasks = null;
    disposeLayoutShifts?.();
    disposeLayoutShifts = null;
    disposed = true;
  });
  onSettled(() => {
    const start = (): void => {
      props.onOpened();
      if (props.installPerfAssertions) {
        disposeLongTasks ??= installLongTaskPerfAssertion();
        if (areHotAssertsEnabled())
          void LAYOUT_SHIFT.load().then((shift) => {
            if (!disposed)
              disposeLayoutShifts ??= shift.installLayoutShiftAssertion();
          });
      }
      reportAppUsable();
      void Promise.allSettled([
        ENGLISH_MESSAGES.load().then(({ messages }) =>
          i18n.load('en', messages)
        ),
        pool.mutationRegistry(),
        subs.prefetch(),
      ]).then(() => {
        reportAppPrefetched();
      });
    };
    opening.afterReveal(start);
  });
  return null;
}

function createGoToSpaces(args: {
  readonly reloadOnError: () => boolean;
  readonly isOnline: () => boolean;
  readonly hardReload: (path: string) => void;
  readonly navigate: ReturnType<typeof useNavigate>;
}): (reset: () => void) => void {
  return (reset) => {
    if (args.reloadOnError() && args.isOnline()) {
      args.hardReload('/');
      return;
    }
    args.navigate('/');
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

function ProductAppBody(props: {
  readonly host: AppHostCapabilities;
  readonly children: JSX.Element;
  readonly openingActive: () => boolean;
  readonly onOpened: () => void;
}): JSX.Element {
  const subs = useAppSubs();
  return (
    <AppProvidersOuter host={props.host}>
      <Show when={props.host.persistHref}>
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
                        installPerfAssertions={props.host.installPerfAssertions}
                        onOpened={props.onOpened}
                      />
                      <DeferredFallback value={() => <BootLoadingShell />}>
                        <PersistentTabDeck
                          prewarmReady={() =>
                            !props.openingActive() && props.host.prewarmTabs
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
  const host = (): AppHostCapabilities =>
    props.host ?? (props.embedded ? EMBEDDED_APP_HOST : BROWSER_APP_HOST);
  const availability = originAvailabilityFor(env);
  const goToSpaces = createGoToSpaces({
    reloadOnError: () => host().reloadOnError,
    isOnline: () => env.lifecycle.isOnline(),
    hardReload: env.hardReload,
    navigate: useNavigate(),
  });
  const [openingActive, setOpeningActive] = createSignal(true);
  useOriginAvailabilityLifecycle(availability);
  return (
    <OriginAvailabilityProvider value={availability}>
      <AppThemeProvider
        kv={env.kv}
        motion={env.motion}
        manageDocumentTheme={host().manageDocumentTheme}
      >
        <RootErrorBoundary
          copyError={env.clipboard.writeText}
          goToSpaces={goToSpaces}
        >
          <AppRouterProvider documentHistory={host().documentHistory}>
            <Show when={host().trackScreenExperience}>
              <ScreenExperience />
            </Show>
            <ProductAppBody
              host={host()}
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
