import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { i18n } from '@libs/app-root-shared-ts/i18n';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  AudioPlaybackProvider,
  SoundEngineProvider,
  SoundsPreferenceProvider,
} from '@pkgs/sounds-client-ts/solid';
import { SpinnerProvider } from '@pkgs/ui-root-client-ts/spinner-context';
import type { JSX } from '@solidjs/web';
import { useBrowserOpening } from './browser-opening';
import { DevicePortsProvider } from './device-ports-context';
import { PerfRoot } from './perf-root';
import { UiCueSoundProvider } from './ui-cue-sound-provider';

export function AppShellProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const env = useClientEnv();
  const opening = useBrowserOpening();
  return (
    <DevicePortsProvider network={env.network} devMenu={env.devMenu}>
      <AudioPlaybackProvider value={env.audio}>
        <SoundsPreferenceProvider>
          <SoundEngineProvider>
            <UiCueSoundProvider>
              <I18nProvider i18n={i18n}>
                <SpinnerProvider quietActivity={opening?.quietActivity}>
                  <PerfRoot>{props.children}</PerfRoot>
                </SpinnerProvider>
              </I18nProvider>
            </UiCueSoundProvider>
          </SoundEngineProvider>
        </SoundsPreferenceProvider>
      </AudioPlaybackProvider>
    </DevicePortsProvider>
  );
}
