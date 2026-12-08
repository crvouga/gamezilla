import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { CommandRegistryProvider } from '@pkgs/ui-root-client-ts/command-registry-context';
import { KeyboardShortcutScope } from '@pkgs/ui-root-client-ts/keyboard-shortcut-scope';
import { useCommandPalette } from '@pkgs/ui-root-client-ts/use-command-palette';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { AppCommands } from './app-commands';
import { AppUpdateRequiredBanner } from './app-update-required';
import { useEmbeddedApp } from './embedded-app-context';
import { usePerfHudPreference } from './perf-hud-preference';

const CommandPalette = deferredComponent(
  () => import('@pkgs/ui-root-client-ts/command-palette'),
  'CommandPalette',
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
      <CommandPalette
        dataSet={{ testid: Handles.commandPalette }}
        inputDataSet={{ testid: Handles.commandPaletteInput }}
      />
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
  const embedded = useEmbeddedApp();
  return (
    <Show
      when={embedded}
      fallback={
        <KeyboardShortcutScope active>
          <CommandRegistryProvider enableDefaultShortcuts>
            <AppCommands />
            <DeferredCommandPalette />
            {props.children}
          </CommandRegistryProvider>
        </KeyboardShortcutScope>
      }
    >
      <CommandRegistryProvider enableDefaultShortcuts>
        <AppCommands />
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
