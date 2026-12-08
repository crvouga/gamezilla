import type { JSX } from '@solidjs/web';
import { createContext, untrack, useContext } from 'solid-js';

export type AppHostCapabilities = {
  readonly documentHistory: boolean;
  readonly manageShortcutScope: boolean;
  readonly persistHref: boolean;
  readonly installPerfAssertions: boolean;
  readonly trackScreenExperience: boolean;
  readonly prewarmTabs: boolean;
  readonly reloadOnError: boolean;
  readonly manageDocumentTheme: boolean;
  readonly containFixedPortals: boolean;
};

export const BROWSER_APP_HOST: AppHostCapabilities = {
  documentHistory: true,
  manageShortcutScope: true,
  persistHref: false,
  installPerfAssertions: true,
  trackScreenExperience: true,
  prewarmTabs: true,
  reloadOnError: true,
  manageDocumentTheme: true,
  containFixedPortals: false,
};

export const EMBEDDED_APP_HOST: AppHostCapabilities = {
  documentHistory: false,
  manageShortcutScope: false,
  persistHref: true,
  installPerfAssertions: false,
  trackScreenExperience: false,
  prewarmTabs: false,
  reloadOnError: false,
  manageDocumentTheme: false,
  containFixedPortals: true,
};

export function mergeAppHost(
  base: AppHostCapabilities,
  overrides?: Partial<AppHostCapabilities>
): AppHostCapabilities {
  return overrides === undefined ? base : { ...base, ...overrides };
}

const AppHostContext = createContext<AppHostCapabilities>(BROWSER_APP_HOST);

export function AppHostProvider(props: {
  readonly host: AppHostCapabilities;
  readonly children: JSX.Element;
}): JSX.Element {
  const host = untrack(() => props.host);
  return <AppHostContext value={host}>{props.children}</AppHostContext>;
}

export function useAppHost(): AppHostCapabilities {
  return useContext(AppHostContext);
}

export function EmbeddedAppProvider(props: {
  readonly embedded: boolean;
  readonly host?: AppHostCapabilities | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const host = untrack(
    () => props.host ?? (props.embedded ? EMBEDDED_APP_HOST : BROWSER_APP_HOST)
  );
  return <AppHostProvider host={host}>{props.children}</AppHostProvider>;
}

export function useEmbeddedApp(): boolean {
  return !useAppHost().documentHistory;
}
