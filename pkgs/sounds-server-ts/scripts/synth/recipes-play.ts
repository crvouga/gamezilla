import type { Recipe } from './kit';
import { bars, bells, click, cloth, key, recipe, softs, swish } from './kit';

const MISC: readonly Recipe[] = [
  recipe('misc.loadingComplete', 'feedback', 'Loading finished', [
    ...bars(['A5', 'D6'], 65, 130),
  ]),
  recipe('misc.refresh', 'control', 'Content refreshed', [
    swish(2400, 150, 60, { gain: 0.7 }),
    click(4000, 80, 0.4),
  ]),
  recipe('misc.syncStarted', 'control', 'Syncing began', [
    ...bars(['E5'], 0, 90, { brightness: 0.5 }),
  ]),
  recipe('misc.syncCompleted', 'feedback', 'Syncing finished', [
    ...bars(['A5', 'D6'], 60, 110, { gain: 0.8 }),
  ]),
  recipe('misc.syncFailed', 'feedback', 'Syncing failed', [
    ...softs(['F#4', 'D4'], 80, 140),
  ]),
  recipe('misc.downloadComplete', 'feedback', 'A download finished', [
    ...bars(['D5', 'A5', 'D6'], 60, 120),
  ]),
  recipe('misc.uploadComplete', 'feedback', 'An upload finished', [
    ...bars(['A5', 'D6'], 60, 120),
  ]),
  recipe('misc.search', 'control', 'A search runs', [
    swish(2600, 110, 40, { gain: 0.5 }),
    ...bars(['E5'], 0, 80, { startMs: 20, gain: 0.7 }),
  ]),
  recipe('misc.searchClear', 'control', 'A search is cleared', [
    ...softs(['A4'], 0, 90, { gain: 0.8 }),
    click(3000, 0, 0.3),
  ]),
  recipe('misc.favorite', 'control', 'Marked as a favorite', [
    ...bells(['A5', 'D6'], 60, 150, { gain: 0.8 }),
  ]),
  recipe('misc.unfavorite', 'control', 'Removed from favorites', [
    ...softs(['A4'], 0, 100, { gain: 0.8 }),
  ]),
  recipe('misc.bookmark', 'control', 'A bookmark is saved', [
    key(210, 45),
    ...bars(['E5'], 0, 70, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('misc.pin', 'control', 'An item is pinned', [
    key(230, 50),
    ...bars(['A5'], 0, 70, { startMs: 4, gain: 0.7 }),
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
  recipe('misc.share', 'control', 'Content is shared', [
    swish(2200, 140, 50, { gain: 0.6 }),
    ...bars(['A5', 'D6'], 55, 90, { startMs: 40, gain: 0.8 }),
  ]),
];

const COMMERCE: readonly Recipe[] = [
  recipe('commerce.purchase', 'reward', 'A purchase completes', [
    ...bars(['D5', 'A5'], 80, 150),
    ...bells(['D6', 'A6'], 90, 320, { startMs: 160 }),
    click(4200, 0, 0.4),
  ]),
  recipe('commerce.refund', 'feedback', 'A refund lands', [
    ...softs(['A4', 'D4'], 90, 150),
    click(2600, 0, 0.3),
  ]),
  recipe('commerce.unlock', 'reward', 'Something is unlocked', [
    ...bars(['E5', 'A5', 'D6'], 70, 130),
    ...bells(['A6'], 0, 360, { startMs: 200, gain: 0.7 }),
  ]),
  recipe('commerce.inventoryAdd', 'control', 'An item joins the inventory', [
    key(210, 50),
    ...bars(['A5'], 0, 80, { startMs: 4, gain: 0.7 }),
  ]),
  recipe(
    'commerce.inventoryRemove',
    'control',
    'An item leaves the inventory',
    [
      cloth(120, 110, 1200, { gain: 0.8 }),
      ...softs(['A4'], 0, 80, { startMs: 10, gain: 0.6 }),
    ]
  ),
];

const GAMEPLAY: readonly Recipe[] = [
  recipe('gameplay.turnStart', 'play', 'It becomes your turn', [
    ...bars(['D5', 'A5'], 65, 110),
  ]),
  recipe('gameplay.turnEnd', 'play', 'Your turn ends', [
    key(190, 45),
    click(3600, 0, 0.4),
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
  recipe('gameplay.scoreDecrease', 'play', 'Points are lost', [
    ...softs(['A4', 'E4'], 55, 100),
  ]),
  recipe('gameplay.combo', 'play', 'A combo builds', [
    ...bars(['A5', 'D6'], 40, 80),
    click(4600, 0, 0.4),
  ]),
  recipe('gameplay.comboBreak', 'play', 'A combo ends', [
    key(120, 50),
    ...softs(['E4'], 0, 90, { startMs: 5, gain: 0.7 }),
  ]),
  recipe('gameplay.checkpoint', 'message', 'A checkpoint is reached', [
    ...bars(['D5', 'F#5'], 80, 160),
    ...bells(['A5'], 0, 360, { startMs: 170, gain: 0.7 }),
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
