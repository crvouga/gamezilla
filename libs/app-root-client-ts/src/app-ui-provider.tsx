import { Handles } from '@libs/test-ids-shared-ts/handles';
import { CommandPalette } from '@pkgs/ui-root-client-ts/command-palette';
import { CommandRegistryProvider } from '@pkgs/ui-root-client-ts/command-registry-context';
import { KeyboardShortcutScope } from '@pkgs/ui-root-client-ts/keyboard-shortcut-scope';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { AppCommands } from './app-commands';
import { AppUpdateRequiredBanner } from './app-update-required';
import { useEmbeddedApp } from './embedded-app-context';
import { PerfHudOverlay } from './perf-hud-overlay';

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
            <CommandPalette
              dataSet={{ testid: Handles.commandPalette }}
              inputDataSet={{ testid: Handles.commandPaletteInput }}
            />
            {props.children}
          </CommandRegistryProvider>
        </KeyboardShortcutScope>
      }
    >
      <CommandRegistryProvider enableDefaultShortcuts>
        <AppCommands />
        <CommandPalette
          dataSet={{ testid: Handles.commandPalette }}
          inputDataSet={{ testid: Handles.commandPaletteInput }}
        />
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
      <PerfHudOverlay />
      <AppCommandRegistry>{props.children}</AppCommandRegistry>
    </>
  );
}
