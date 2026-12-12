import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { ObjectStorePrefix } from '@pkgs/object-store-root-shared-ts/prefixes';
import {
  ElevenLabsTtsProvider,
  type ElevenLabsTtsProviderOptions,
} from '@pkgs/tts-elevenlabs-shared-ts/elevenlabs-tts-provider';
import { synthesizeWithCache } from '@pkgs/tts-root-server-ts/tts-synthesize';
import { coachRecordings } from '@pkgs/tts-root-shared-ts/coach-script';
import type { TtsProvider } from '@pkgs/tts-root-shared-ts/tts-provider';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';

export async function generateCoach(
  store: ObjectStore,
  apiKey: () => string,
  fetch: ElevenLabsTtsProviderOptions['fetch']
) {
  const objectStore = store.withPrefix(ObjectStorePrefix.ttsAudio);
  const provider: TtsProvider = {
    id: 'elevenlabs',
    synthesize: (input) =>
      new ElevenLabsTtsProvider({ apiKey: apiKey(), fetch }).synthesize(input),
  };
  const lines = coachRecordings();
  let generated = 0;
  for (const text of lines) {
    const result = await synthesizeWithCache(
      { objectStore, provider },
      {
        text,
        voice: DEFAULT_TTS_VOICE,
        format: 'mp3',
      }
    );
    if (!result.cached) generated++;
  }
  return { generated, total: lines.size };
}
