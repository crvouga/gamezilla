import { useClock } from '@pkgs/clock-client-ts/solid';
import { useOptionalSoundEngine } from '@pkgs/sounds-client-ts/solid';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createEffect } from 'solid-js';
import {
  createPolicedCuePort,
  HOT_CUES,
  UI_SOUND_THEME,
} from './ui-sound-theme';

const HOT_SOUNDS = HOT_CUES.map((cue) => UI_SOUND_THEME[cue]);

/**
 * The app's sound theme: turns the design system's cues into the sounds the
 * sound engine plays. The engine owns mute, master volume and reduced motion,
 * so a muted app stays silent through this provider too.
 */
export function UiCueSoundProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useOptionalSoundEngine();
  const clock = useClock();
  const port = createPolicedCuePort((sound) => engine?.().play(sound), clock);
  createEffect(
    () => engine?.(),
    (current) => current?.warm(HOT_SOUNDS)
  );
  return <UiCueProvider value={port}>{props.children}</UiCueProvider>;
}
