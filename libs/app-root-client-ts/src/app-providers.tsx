import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import type { JSX } from '@solidjs/web';
import { AppAuthProvider } from './app-auth-provider';
import { AppInfrastructureProvider } from './app-infrastructure-provider';
import { AppLocalDatabaseProvider } from './app-local-database-provider';
import { AppServicesProvider } from './app-services-provider';
import { AppShellProvider } from './app-shell-provider';
import { AppThemeProvider } from './app-theme-provider';
import { AppUiPortals } from './app-ui-portals';
import {
  type AppHostCapabilities,
  BROWSER_APP_HOST,
  EMBEDDED_APP_HOST,
  EmbeddedAppProvider,
} from './embedded-app-context';

export function AppProvidersOuter(props: {
  readonly children: JSX.Element;
  readonly embedded?: boolean | undefined;
  readonly host?: AppHostCapabilities | undefined;
}): JSX.Element {
  return (
    <EmbeddedAppProvider embedded={props.embedded ?? false} host={props.host}>
      <AppShellProvider>
        <AppInfrastructureProvider>
          <AppAuthProvider>
            <AppServicesProvider>
              <AppUiPortals>{props.children}</AppUiPortals>
            </AppServicesProvider>
          </AppAuthProvider>
        </AppInfrastructureProvider>
      </AppShellProvider>
    </EmbeddedAppProvider>
  );
}

export function AppProvidersSession(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return <AppLocalDatabaseProvider>{props.children}</AppLocalDatabaseProvider>;
}

/** Full stack (tests / hosts that do not need a paint split). */
export function AppProviders(props: {
  readonly children: JSX.Element;
  readonly embedded?: boolean | undefined;
  readonly host?: AppHostCapabilities | undefined;
}): JSX.Element {
  const env = useClientEnv();
  const host = (): AppHostCapabilities =>
    props.host ??
    (props.embedded === true ? EMBEDDED_APP_HOST : BROWSER_APP_HOST);
  return (
    <AppThemeProvider
      kv={env.kv}
      motion={env.motion}
      manageDocumentTheme={host().manageDocumentTheme}
    >
      <AppProvidersOuter embedded={props.embedded} host={host()}>
        <AppProvidersSession>{props.children}</AppProvidersSession>
      </AppProvidersOuter>
    </AppThemeProvider>
  );
}
