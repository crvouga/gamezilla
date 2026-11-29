import { expect, test } from 'bun:test';
import { puzzleSoundSourceKey } from '@libs/game-session-harness-ts/puzzle-sound-source';

// regression: browser-puzzle-sound-asset-origin
test('the hosted Vite cue and its harness file name the same complete asset', () => {
  const browser =
    'http://127.0.0.1:42627/@fs/home/runner/work/source-core/source-core/pkgs/sounds-shared-ts/assets/gameplay/chess/move-1.mp3';
  const harness =
    'file:///home/chris-vouga/source-core/pkgs/sounds-shared-ts/assets/gameplay/chess/move-1.mp3';
  expect(puzzleSoundSourceKey(browser)).toBe(puzzleSoundSourceKey(harness));
  expect(puzzleSoundSourceKey(browser)).not.toBe(
    puzzleSoundSourceKey(
      'file:///home/chris-vouga/source-core/pkgs/other-shared-ts/assets/gameplay/chess/move-1.mp3'
    )
  );
  expect(puzzleSoundSourceKey(browser)).not.toBe(
    puzzleSoundSourceKey(
      'file:///home/chris-vouga/source-core/pkgs/sounds-shared-ts/assets/gameplay/other/move-1.mp3'
    )
  );
  expect(puzzleSoundSourceKey('move')).toBe('move');
});
