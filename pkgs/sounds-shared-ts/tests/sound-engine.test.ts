import { expect, test } from 'bun:test';
import { createInMemoryAudioPlaybackPort } from '../src/in-memory-audio-playback-port';
import { createSoundEngine } from '../src/sound-engine';

test('a cold sound engine allocates only the cue requested by the first interaction', () => {
  const audio = createInMemoryAudioPlaybackPort();
  const engine = createSoundEngine({ audio });
  expect(audio.players()).toHaveLength(0);
  engine.play('navigation.click');
  engine.play('navigation.click');
  expect(audio.players()).toHaveLength(1);
  engine.dispose();
});
