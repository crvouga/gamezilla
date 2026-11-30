/** @jsxImportSource @solidjs/web */
/**
 * Product client root — `ClientEnvProvider` is applied by `createClient`.
 * Rendered as the router's root layout, so `props.children` is the route outlet.
 * Production and harnesses mount the same component; embedded hosts (multi-App
 * product-harness) get a memory history from `createClient` instead of the URL.
 *
 * Paint order (low-end Android): AppFrame chrome → session/SQLite. Nothing
 * gates the frame: fonts swap in (`font-display: swap`) and sync boot shows
 * {@link BootLoadingShell} inside it (see README.md). Anything a
 * sub needs painted above the SQLite gate — an unread-count root, a game
 * registry — is its `chrome` contribution, mounted by `AppProvidersSession`.
 */

import { reportAppUsable } from '@libs/app-env-client-ts/browser-boundaries';
import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { GlobalMenuIdentityRoot } from '@libs/app-env-client-ts/global-menu-identity-context';
import { openAppAt } from '@libs/app-root-shared-ts/reload-app';
import { OriginAvailabilityProvider } from '@pkgs/http-client-client-ts/solid';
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

/** What the app tells a person wherever they are: offline, or out of reach. */
function AppStatus(): JSX.Element {
  return (
    <StackHorizontal align="center" gap="sm">
      <WorkOfflineStatus />
      <ConnectionNotice />
    </StackHorizontal>
  );
}

/**
 * The opening carries only what the first screen needs; each sub loads the
 * rest once the app is on screen, before a person reaches it. That is also
 * the moment the app is usable: its tabs, not the opening's, answer a tap.
 */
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
  // A fresh page leaves the crash behind. Embedded Apps share one page, so
  // they move their own in-memory router and re-render instead.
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
                          {/* Lazy routes load their chunk behind one loading state. */}
                          <Loading fallback={<BootLoadingShell />}>
                            <OpeningContent>
                              <PrefetchAfterOpening />
                              {props.children}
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
