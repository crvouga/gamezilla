import type { Recipe } from './kit';
import { bars, bells, cloth, key, recipe, softs } from './kit';

const MISC: readonly Recipe[] = [
  recipe('misc.uploadComplete', 'feedback', 'An upload finished', [
    cloth(130, 50, 700, { gain: 0.6 }),
    ...softs(['D4', 'A4'], 45, 75, { startMs: 8, gain: 0.6 }),
  ]),
  recipe('misc.archive', 'control', 'An item is archived', [
    cloth(110, 120, 900, { gain: 0.8 }),
    ...softs(['E4'], 0, 85, { startMs: 20, gain: 0.55 }),
  ]),
  recipe('misc.delete', 'control', 'An item is deleted', [
    key(110, 75),
    cloth(90, 110, 800, { gain: 0.65 }),
    ...softs(['D4'], 0, 85, { startMs: 10, gain: 0.55 }),
  ]),
];

const COMMERCE: readonly Recipe[] = [];

const GAMEPLAY: readonly Recipe[] = [
  recipe('gameplay.turnStart', 'play', 'It becomes your turn', [
    cloth(130, 50, 700, { gain: 0.65 }),
    ...softs(['A4'], 0, 70, { startMs: 8, gain: 0.55 }),
  ]),
  recipe('gameplay.move', 'play', 'A piece slides to a new cell', [
    cloth(125, 70, 800, { gain: 0.9 }),
    key(165, 42, 0, 0.5),
  ]),
  recipe('gameplay.capture', 'play', 'A piece is taken', [
    cloth(95, 110, 950, { gain: 0.9 }),
    key(145, 72, 0, 0.75),
  ]),
  recipe('gameplay.place', 'play', 'A piece is set down', [
    cloth(130, 65, 850, { gain: 0.85 }),
    key(175, 48, 0, 0.65),
  ]),
  recipe('gameplay.select', 'touch', 'A piece is picked up', [
    cloth(135, 38, 700, { gain: 0.7 }),
    key(180, 34, 0, 0.65),
  ]),
  recipe('gameplay.deselect', 'touch', 'A piece is put back', [
    cloth(105, 38, 620, { gain: 0.75 }),
    key(140, 34, 0, 0.6),
  ]),
  recipe('gameplay.timerWarning', 'feedback', 'The clock is running low', [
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
    cloth(130, 45, 700, { gain: 0.6 }),
    ...softs(['D4', 'A4'], 45, 75, { startMs: 6, gain: 0.6 }),
  ]),
  recipe('gameplay.combo', 'play', 'A combo builds', [
    cloth(135, 45, 750, { gain: 0.55 }),
    ...softs(['A4', 'D5'], 40, 75, { startMs: 6, gain: 0.65 }),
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
