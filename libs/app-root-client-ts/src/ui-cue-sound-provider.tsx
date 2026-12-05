import { useClock } from '@pkgs/clock-client-ts/solid';
import { useOptionalSoundEngine } from '@pkgs/sounds-client-ts/solid';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createPolicedCuePort } from './ui-sound-theme';

export function UiCueSoundProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useOptionalSoundEngine();
  const clock = useClock();
  const port = createPolicedCuePort(
    (sound, options) => engine?.().play(sound, options),
    clock
  );
  return <UiCueProvider value={port}>{props.children}</UiCueProvider>;
}
