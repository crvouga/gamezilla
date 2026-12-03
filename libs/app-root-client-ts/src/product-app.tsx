import { reportAppUsable } from '@libs/app-env-client-ts/browser-boundaries';
import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { GlobalMenuIdentityRoot } from '@libs/app-env-client-ts/global-menu-identity-context';
import { openAppAt } from '@libs/app-root-shared-ts/reload-app';
import { OriginAvailabilityProvider } from '@pkgs/http-client-client-ts/solid';
import { ScreenQueryOpening } from '@pkgs/sync-engine-client-ts/screen-query-opening';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import { AppFrameChromeProvider } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { AppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { useNavigate } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { Loading, onSettled, Show } from 'solid-js';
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
import { RootErrorBoundary } from './root-error-boundary';
import { ScreenExperience } from './screen-experience';
import { SyncStatusRoot } from './sync-status-context';
import { WorkOfflineStatus } from './work-offline-status';

export type ProductAppProps = {
  /** Multi-App product-harness: in-memory router, no document-level shortcuts. */
  readonly embedded: boolean;
  /** Router outlet. */
  readonly children: JSX.Element;
};

function AppStatus(): JSX.Element {
  return (
    <StackHorizontal align="center" gap="sm">
      <WorkOfflineStatus />
      <ConnectionNotice />
    </StackHorizontal>
  );
}

function PrefetchAfterOpening(): JSX.Element {
  const subs = useAppSubs();
  const opening = useBrowserOpening();
  onSettled(() => {
    const start = (): void => {
      reportAppUsable();
      void subs.prefetch();
    };
    if (opening === null) start();
    else opening.afterReveal(start);
  });
  return null;
}

export function ProductApp(props: ProductAppProps): JSX.Element {
  const env = useClientEnv();
  const subs = useAppSubs();
  const availability = originAvailabilityFor(env);
  const navigate = useNavigate();
  const goToSpaces = (reset: () => void): void => {
    if (!props.embedded) {
      openAppAt('/');
      return;
    }
    navigate('/');
    reset();
  };
  onSettled(() => {
    availability.start();
    return () => availability.stop();
  });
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
                              <PrefetchAfterOpening />
                              <ScreenQueryOpening value={env.timers}>
                                {props.children}
                              </ScreenQueryOpening>
                            </OpeningContent>
                          </Loading>
                        </AppProvidersSession>
                      </AppFrame>
                    </AppFrameChromeProvider>
                  </subs.Chrome>
                </GlobalMenuIdentityRoot>
              </SyncStatusRoot>
            </AppProvidersOuter>
          </AppRouterProvider>
        </RootErrorBoundary>
      </AppThemeProvider>
    </OriginAvailabilityProvider>
  );
}
