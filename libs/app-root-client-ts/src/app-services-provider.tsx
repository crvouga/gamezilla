import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { createCoachDialogue } from '@pkgs/game-coach-shared-ts/coach-dialogue';
import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import { useKv } from '@pkgs/kv-root-client-ts/solid';
import { LlmContextProvider } from '@pkgs/llm-root-client-ts/solid';
import { ObjectStoreProvider } from '@pkgs/object-store-root-client-ts/solid';
import { createSpeak, TtsProvider } from '@pkgs/tts-root-client-ts/solid';
import { CoachVoiceProvider } from '@pkgs/ui-root-client-ts/coach-voice';
import type { JSX } from '@solidjs/web';

function AppLlm(props: { readonly children: JSX.Element }): JSX.Element {
  const env = useClientEnv();
  const kv = useKv();
  const http = useHttpClient();
  return (
    <LlmContextProvider apiUrl={env.serverUrl} kv={kv} http={http}>
      {props.children}
    </LlmContextProvider>
  );
}

export function AppServicesProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const env = useClientEnv();
  return (
    <ObjectStoreProvider value={env.objectStore}>
      <AppLlm>
        <TtsProvider apiUrl={env.serverUrl} preloadCoach>
          <CoachVoiceProvider
            createDialogue={createCoachDialogue}
            value={createSpeak}
          >
            {props.children}
          </CoachVoiceProvider>
        </TtsProvider>
      </AppLlm>
    </ObjectStoreProvider>
  );
}
