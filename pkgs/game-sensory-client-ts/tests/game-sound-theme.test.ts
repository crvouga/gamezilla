import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createRecordingHaptics } from '@pkgs/device-shared-ts/haptics';
import {
  createArbitratedGameCuePort,
  createGameCuePort,
  GAME_AMBIENCE_SOUNDS,
  GAME_CUE_COOLDOWN_MS,
  GAME_CUE_HAPTICS,
  GAME_CUE_SOUNDS,
} from '@pkgs/game-sensory-client-ts/game-sound-theme';
import { isSoundId } from '@pkgs/sounds-shared-ts/sound-id';
import {
  GAME_AMBIENCE_THEMES,
  GAME_CUES,
} from '@pkgs/turn-game-shared-ts/game-cue';

test('every game cue has a sound and every sound is one the app has', () => {
  expect(Object.keys(GAME_CUE_SOUNDS).sort()).toEqual([...GAME_CUES].sort());
  for (const sound of Object.values(GAME_CUE_SOUNDS)) {
    expect(isSoundId(sound)).toBe(true);
  }
  expect(Object.keys(GAME_AMBIENCE_SOUNDS).sort()).toEqual(
    [...GAME_AMBIENCE_THEMES].sort()
  );
  for (const sound of Object.values(GAME_AMBIENCE_SOUNDS)) {
    expect(isSoundId(sound)).toBe(true);
  }
});

function playedThrough() {
  const { clock } = createHarnessClock();
  const heard: string[] = [];
  const haptics = createRecordingHaptics();
  const port = createGameCuePort({
    clock,
    play: (sound) => heard.push(sound),
    haptics,
  });
  return { port, heard, haptics, advance: clock.advance };
}

test('a cue sounds the sound its theme names and triggers optional haptics', () => {
  const { port, heard, haptics } = playedThrough();
  port.play('win');
  port.play('refused');
  expect(heard).toEqual(['gameplay.victory', 'gameplay.invalidMove']);
  const winHaptic = GAME_CUE_HAPTICS.win;
  const refusedHaptic = GAME_CUE_HAPTICS.refused;
  if (winHaptic === undefined || refusedHaptic === undefined) {
    throw new Error('Expected haptic mappings for win and refused');
  }
  expect(haptics.calls).toEqual([winHaptic, refusedHaptic]);
});

test('the same cue within the cooldown sounds once, a different cue still sounds', () => {
  const { port, heard, advance } = playedThrough();
  port.play('move');
  port.play('move');
  port.play('capture');
  expect(heard).toEqual(['gameplay.move', 'gameplay.capture']);
  advance(GAME_CUE_COOLDOWN_MS - 1);
  port.play('move');
  expect(heard).toHaveLength(2);
  advance(1);
  port.play('move');
  expect(heard).toEqual(['gameplay.move', 'gameplay.capture', 'gameplay.move']);
});

test('microtask layer arbitration keeps only the highest-priority cue in the same tick', async () => {
  const { clock } = createHarnessClock();
  const heard: string[] = [];
  const port = createArbitratedGameCuePort({
    clock,
    play: (sound) => heard.push(sound),
  });
  port.play('move');
  port.play('win');
  port.play('capture');
  await Promise.resolve();
  expect(heard).toEqual(['gameplay.victory']);
});

// regression: arbitration-drops-a-move-own-cues
test('cues of the same layer in one tick all sound, in order, while a higher layer still wins', async () => {
  const { clock } = createHarnessClock();
  const heard: string[] = [];
  const port = createArbitratedGameCuePort({
    clock,
    play: (sound) => heard.push(sound),
  });
  port.play('drop');
  port.play('land');
  port.play('drop');
  await Promise.resolve();
  expect(heard).toEqual(['gameplay.drop', 'gameplay.land']);
  port.play('puzzle-correct');
  port.play('move');
  port.play('win');
  port.play('your-turn');
  await Promise.resolve();
  expect(heard).toEqual(['gameplay.drop', 'gameplay.land', 'gameplay.victory']);
});
