import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { CommandRegistryProvider } from '@pkgs/ui-root-client-ts/command-registry-context';
import { KeyboardShortcutScope } from '@pkgs/ui-root-client-ts/keyboard-shortcut-scope';
import { useCommandPalette } from '@pkgs/ui-root-client-ts/use-command-palette';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { AppUpdateRequiredBanner } from './app-update-required';
import { useAppHost } from './embedded-app-context';
import { usePerfHudPreference } from './perf-hud-preference';

const AppCommandPalette = deferredComponent(
  () => import('./app-commands'),
  'AppCommandPalette',
  { fallback: () => null }
);

const PerfHudOverlay = deferredComponent(
  () => import('./perf-hud-overlay'),
  'PerfHudOverlay',
  { fallback: () => null }
);

function DeferredCommandPalette(): JSX.Element {
  const palette = useCommandPalette();
  return (
    <Show when={palette.isOpen()}>
      <AppCommandPalette />
    </Show>
  );
}

function DeferredPerfHudOverlay(): JSX.Element {
  const { enabled } = usePerfHudPreference();
  return (
    <Show when={enabled()}>
      <PerfHudOverlay />
    </Show>
  );
}

function AppCommandRegistry(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const host = useAppHost();
  return (
    <Show
      when={!host.manageShortcutScope}
      fallback={
        <KeyboardShortcutScope active>
          <CommandRegistryProvider enableDefaultShortcuts>
            <DeferredCommandPalette />
            {props.children}
          </CommandRegistryProvider>
        </KeyboardShortcutScope>
      }
    >
      <CommandRegistryProvider enableDefaultShortcuts>
        <DeferredCommandPalette />
        {props.children}
      </CommandRegistryProvider>
    </Show>
  );
}

export function AppUiProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <>
      <AppUpdateRequiredBanner />
      <DeferredPerfHudOverlay />
      <AppCommandRegistry>{props.children}</AppCommandRegistry>
    </>
  );
}
