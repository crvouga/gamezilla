import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { createCoachDialogue } from '@pkgs/game-coach-shared-ts/coach-dialogue';
import { ObjectStoreProvider } from '@pkgs/object-store-root-client-ts/solid';
import { createSpeak, TtsProvider } from '@pkgs/tts-root-client-ts/solid';
import { CoachVoiceProvider } from '@pkgs/ui-root-client-ts/coach-voice';
import type { JSX } from '@solidjs/web';

export function AppServicesProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const env = useClientEnv();
  return (
    <ObjectStoreProvider value={env.objectStore}>
      <TtsProvider apiUrl={env.serverUrl} preloadCoach>
        <CoachVoiceProvider
          createDialogue={createCoachDialogue}
          value={createSpeak}
        >
          {props.children}
        </CoachVoiceProvider>
      </TtsProvider>
    </ObjectStoreProvider>
  );
}
