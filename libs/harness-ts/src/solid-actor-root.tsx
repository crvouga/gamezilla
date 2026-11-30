import type {
  Client,
  ClientAppProps,
} from '@libs/app-root-client-ts/create-client';
import { KeyboardShortcutScope } from '@pkgs/ui-root-client-ts/keyboard-shortcut-scope';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import type { MemoryHistoryAdapter } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { HarnessBrowser } from './browser';

import { HarnessBrowserSheet } from './browser-sheet';

export function harnessActorApp(args: {
  readonly live: Client;
  readonly browser: HarnessBrowser;
  readonly isolateStyles: boolean;
}): Component<ClientAppProps> {
  const App = args.live.App;
  return (props) => (
    <>
      <App embedded={props.embedded} history={props.history} />
      <HarnessBrowserSheet
        browser={args.browser}
        isolateStyles={args.isolateStyles}
      />
    </>
  );
}

export function solidActorRoot(args: {
  readonly live: Client;
  readonly browser: HarnessBrowser;
  readonly history: MemoryHistoryAdapter;
  readonly viewport: { width: number; height: number };
  readonly shortcutsActive: () => boolean;
}): () => JSX.Element {
  const App = harnessActorApp({ ...args, isolateStyles: false });
  return () => (
    <TestViewportProvider value={args.viewport}>
      <KeyboardShortcutScope active={args.shortcutsActive()}>
        <App embedded history={args.history} />
      </KeyboardShortcutScope>
    </TestViewportProvider>
  );
}
