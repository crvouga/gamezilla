import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { coachScript } from '@pkgs/tts-root-shared-ts/coach-script';
import { ttsCacheKey } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';

export async function seedCoachAudio(blob: ObjectStore) {
  for (const text of [
    coachScript.puzzle[0],
    coachScript.sequence[0],
    coachScript.solvedAfterRetry[0],
  ]) {
    const hash = await ttsCacheKey({
      text,
      providerId: 'elevenlabs',
      voice: DEFAULT_TTS_VOICE,
      format: 'mp3',
    });
    await blob.put(
      `shared/tts-audio/elevenlabs/${hash}.mp3`,
      new Uint8Array([255, 251, 144, 0]),
      'audio/mpeg'
    );
  }
}
