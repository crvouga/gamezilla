import type { Recipe } from './kit';
import { bars, bells, click, cloth, key, recipe, softs } from './kit';

const MISC: readonly Recipe[] = [
  recipe('misc.uploadComplete', 'feedback', 'An upload finished', [
    ...bars(['A5', 'D6'], 60, 120),
  ]),
  recipe('misc.archive', 'control', 'An item is archived', [
    cloth(110, 140, 1100, { gain: 0.8 }),
    ...softs(['E4'], 0, 90, { startMs: 20, gain: 0.6 }),
  ]),
  recipe('misc.delete', 'control', 'An item is deleted', [
    key(110, 80),
    cloth(90, 120, 900, { gain: 0.6 }),
    ...softs(['D4'], 0, 90, { startMs: 10, gain: 0.6 }),
  ]),
];

const COMMERCE: readonly Recipe[] = [];

const GAMEPLAY: readonly Recipe[] = [
  recipe('gameplay.turnStart', 'play', 'It becomes your turn', [
    ...bars(['D5', 'A5'], 65, 110),
  ]),
  recipe('gameplay.move', 'play', 'A piece slides to a new cell', [
    cloth(140, 90, 1400),
    click(3000, 0, 0.35),
  ]),
  recipe('gameplay.capture', 'play', 'A piece is taken', [
    key(150, 100),
    cloth(100, 160, 1600, { gain: 0.9 }),
    click(2400, 0, 0.5),
  ]),
  recipe('gameplay.place', 'play', 'A piece is set down', [
    key(200, 60),
    cloth(150, 90, 1600, { gain: 0.8 }),
  ]),
  recipe('gameplay.select', 'touch', 'A piece is picked up', [
    key(220, 35),
    click(4000, 0, 0.5),
  ]),
  recipe('gameplay.deselect', 'touch', 'A piece is put back', [
    key(160, 35),
    click(3000, 0, 0.3),
  ]),
  recipe('gameplay.timerWarning', 'play', 'The clock is running low', [
    ...bars(['A5', 'A5'], 130, 70),
  ]),
  recipe('gameplay.timerExpired', 'message', 'The clock ran out', [
    key(110, 120),
    ...softs(['D4', 'B3'], 110, 260),
  ]),
  recipe('gameplay.victory', 'reward', 'You won', [
    ...bars(['D5', 'F#5', 'A5', 'D6'], 95, 200),
    ...bells(['A5', 'D6', 'F#6'], 110, 420, { startMs: 300 }),
  ]),
  recipe('gameplay.defeat', 'message', 'You lost', [
    ...softs(['A4', 'F#4', 'D4', 'B3'], 150, 300),
    cloth(90, 240, 900, { gain: 0.5 }),
  ]),
  recipe('gameplay.draw', 'message', 'The game is drawn', [
    ...bells(['D5'], 0, 420),
    ...bells(['A5'], 0, 420, { startMs: 60, gain: 0.8 }),
  ]),
  recipe('gameplay.scoreIncrease', 'play', 'Points are scored', [
    ...bars(['D5', 'A5'], 45, 90),
  ]),
  recipe('gameplay.combo', 'play', 'A combo builds', [
    ...bars(['A5', 'D6'], 40, 80),
    click(4600, 0, 0.4),
  ]),
  recipe('gameplay.invalidMove', 'play', 'A move is not allowed', [
    key(120, 70),
    ...softs(['F#4'], 0, 90, { gain: 0.6 }),
  ]),
];

export const PLAY_RECIPES: readonly Recipe[] = [
  ...MISC,
  ...COMMERCE,
  ...GAMEPLAY,
];
