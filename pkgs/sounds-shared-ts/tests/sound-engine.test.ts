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

test('cues before the first user gesture allocate no player', () => {
  let activated = false;
  const audio = {
    ...createInMemoryAudioPlaybackPort(),
    canPlayCues: () => activated,
  };
  const engine = createSoundEngine({ audio });
  engine.play('navigation.click');
  expect(audio.players()).toHaveLength(0);
  activated = true;
  engine.play('navigation.click');
  expect(audio.players()).toHaveLength(1);
  engine.dispose();
});

test('looping game music respects musicMuted, muted, volume, and stops on release', () => {
  const audio = createInMemoryAudioPlaybackPort();
  let muted = false;
  let musicMuted = false;
  let volume = 0.8;
  const engine = createSoundEngine({
    audio,
    muted: () => muted,
    musicMuted: () => musicMuted,
    masterVolume: () => volume,
  });

  const stop = engine.startMusic('music.battleshipOcean');
  const musicPlayer = audio.players()[0];
  expect(musicPlayer).toBeDefined();
  if (!musicPlayer) throw new Error('expected music player');
  expect(audio.getStatus(musicPlayer).playing).toBe(true);
  const fullVolume = musicPlayer.volume;

  volume = 0.4;
  engine.syncMusic();
  expect(musicPlayer.volume).toBeCloseTo(fullVolume / 2);

  musicMuted = true;
  engine.syncMusic();
  expect(audio.getStatus(musicPlayer).playing).toBe(false);

  musicMuted = false;
  engine.syncMusic();
  expect(audio.getStatus(musicPlayer).playing).toBe(true);

  muted = true;
  engine.syncMusic();
  expect(audio.getStatus(musicPlayer).playing).toBe(false);

  muted = false;
  engine.syncMusic();
  expect(audio.getStatus(musicPlayer).playing).toBe(true);

  stop();
  expect(audio.getStatus(musicPlayer).playing).toBe(false);
  engine.dispose();
});
