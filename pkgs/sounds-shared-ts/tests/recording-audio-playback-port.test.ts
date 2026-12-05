import { expect, test } from 'bun:test';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import { recordAudioPlayback } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';

// regression: puzzle-sounds-observed-on-wrong-device
test('recording retains the device playback history after replacement and removal', async () => {
  const device = createInMemoryAudioPlaybackPort();
  const recording = recordAudioPlayback(device);
  const player = recording.createPlayer('move');
  await player.play();
  player.pause();
  await player.play();
  player.replace('end');
  await player.play();
  player.remove();
  expect(recording.playedSources()).toEqual(['move', 'move', 'end']);
  expect(recording.playedSources()).toEqual(device.playedSources());
});

test('recording delegates playback and source replacement to the actual device', async () => {
  const device = createInMemoryAudioPlaybackPort();
  const recording = recordAudioPlayback(device);
  const player = recording.createPlayer({ uri: 'first' });
  await player.play();
  const [actual] = device.players();
  if (actual === undefined)
    throw new Error('expected the device to hold a player');
  expect(device.getStatus(actual).playing).toBe(true);
  expect(recording.getStatus(player)).toEqual(device.getStatus(actual));
  player.replace({ uri: 'second' });
  expect(recording.getSource(player)).toEqual(device.getSource(actual));
  player.pause();
  expect(device.getStatus(actual).playing).toBe(false);
  recording.failNextMatching((source) => source === undefined);
  expect(() => recording.createPlayer()).toThrow('Audio device unavailable');
  expect(recording.failures()).toBe(1);
  expect(() => recording.createPlayer()).not.toThrow();
});
