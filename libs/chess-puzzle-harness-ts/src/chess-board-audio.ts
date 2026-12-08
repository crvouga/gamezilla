import type { ProductHarness } from '@libs/harness-ts/harness';
import { chessSoundUrls } from '@pkgs/sounds-shared-ts/chess-sound-urls';
import type { InMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';

function isRecordingPlaybackPort(
  audio: unknown
): audio is InMemoryAudioPlaybackPort {
  return (
    typeof audio === 'object' &&
    audio !== null &&
    'playedSources' in audio &&
    typeof audio.playedSources === 'function'
  );
}

export async function readPuzzleBoardSounds(
  s: ProductHarness,
  actorId: string
): Promise<readonly string[]> {
  const actor = s.actors.get(actorId);
  let played: readonly unknown[];
  if (actor !== undefined) {
    played = await actor.device.playedAudioSources();
  } else {
    const env = await s.harness.client(actorId);
    const audio: unknown = env.audio;
    if (!isRecordingPlaybackPort(audio))
      throw new Error(
        'Consumer sound proof requires a recording playback port'
      );
    played = audio.playedSources();
  }
  const names = new Map<unknown, string>(
    Object.entries(chessSoundUrls).map(([name, source]) => [source, name])
  );
  return played.flatMap((source) => {
    const name = names.get(source);
    return name === undefined ? [] : [name];
  });
}
