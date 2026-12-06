import { expect, test } from 'bun:test';
import { UI_SOUND_THEME } from '@pkgs/design-system-client-ts/ui-sound-theme';
import {
  GAME_AMBIENCE_SOUNDS,
  GAME_CUE_SOUNDS,
} from '@pkgs/game-sensory-client-ts/game-sound-theme';
import { chessSoundUrls } from '@pkgs/sounds-shared-ts/chess-sound-urls';
import { soundManifest } from '@pkgs/sounds-shared-ts/manifest';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';

const ASSET_URLS: Readonly<Record<string, string>> = soundAssetUrls;
const CHESS_BOARD_URLS: ReadonlySet<string> = new Set(
  Object.values(chessSoundUrls)
);

function playedByATheme(): ReadonlySet<string> {
  const played = new Set<string>([
    ...Object.values(UI_SOUND_THEME),
    ...Object.values(GAME_CUE_SOUNDS),
    ...Object.values(GAME_AMBIENCE_SOUNDS),
  ]);
  for (const entry of soundManifest) {
    if (CHESS_BOARD_URLS.has(ASSET_URLS[entry.id] ?? '')) played.add(entry.id);
  }
  return played;
}

test('every sound in the library is played by a cue, so no sound sits unused', () => {
  const played = playedByATheme();
  const unused = soundManifest
    .map((entry) => entry.id)
    .filter((id) => !played.has(id));
  expect(unused).toEqual([]);
});

test('every sound a theme plays is in the library', () => {
  const ids = new Set(soundManifest.map((entry) => entry.id));
  const missing = [...playedByATheme()].filter((id) => !ids.has(id));
  expect(missing).toEqual([]);
});
