import { test } from '../../storybook/browser-test';
import { verifyBoardRegression } from './board-regression-verifier';

// regression: word-tiles-blank-letter-content-overflow
test('screens-games-word-tiles-board--assign-a-blank regression word-tiles-blank-letter-content-overflow', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--assign-a-blank',
    390
  );
});

// regression: word-tiles-blank-chooser-pushes-precision-below-fold
test('screens-games-word-tiles-puzzle--enlarged-blank regression word-tiles-blank-chooser-pushes-precision-below-fold', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--enlarged-blank',
    1440
  );
});

// regression: shared-board-four-seat-wrapped-name-height
test('screens-game-sessions-stage-board-priority--four-players regression shared-board-four-seat-wrapped-name-height', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-game-sessions-stage-board-priority--four-players',
    390
  );
});

test('screens-games-battleship-board--correct-target-before-firing regression battleship-default-precision-loses-whole-field', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-board--correct-target-before-firing',
    390
  );
});

// regression: battleship-target-context-below-fold
test('screens-games-battleship-board--your-turn regression battleship-target-context-below-fold', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-board--your-turn',
    390
  );
});

test('screens-games-word-tiles-board--your-turn regression word-tiles-phone-precision-default', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--your-turn',
    390
  );
});

test('screens-games-word-tiles-puzzle--ready regression word-tiles-map-fine-target-detour', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--ready',
    390
  );
});

test('screens-games-word-tiles-puzzle--enlarged-blank regression word-tiles-blank-direct-letter-entry', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--enlarged-blank',
    390
  );
});

test('screens-games-word-tiles-puzzle--enlarged-blank regression word-tiles-blank-duplicate-instruction', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--enlarged-blank',
    390
  );
});

// regression: battleship-overview-detached-coordinates
test('screens-games-battleship-setup--empty regression battleship-phone-placement-default', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--empty',
    390
  );
});

// regression: battleship-placement-overview-legibility
test('screens-games-battleship-setup--enlarged-placement regression battleship-placement-overview-legibility', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--enlarged-placement',
    390
  );
});

// regression: battleship-placement-guidance-gap
test('screens-games-battleship-setup--enlarged-placement regression battleship-placement-guidance-gap', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--enlarged-placement',
    390
  );
});

// regression: word-tiles-precision-local-score-below-fold
test('screens-games-word-tiles-board--your-turn regression word-tiles-precision-local-score-below-fold', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--your-turn',
    390
  );
});

// regression: battleship-guidance-check-target
test('screens-games-battleship-setup--empty regression battleship-guidance-check-target', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--empty',
    390
  );
});

// regression: word-tiles-region-composite-hit-target
test('screens-games-word-tiles-board--enlarged-coordinates regression word-tiles-region-composite-hit-target', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--enlarged-coordinates',
    390
  );
});

// regression: game-four-player-identity-line-breaks
test('screens-games-light-cycles-stage--quad-steering regression game-four-player-identity-line-breaks', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-light-cycles-stage--quad-steering',
    390
  );
});

// regression: numberlink-story-missing-save-reason
test('screens-games-numberlink-puzzle--disabled regression numberlink-story-missing-save-reason', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-numberlink-puzzle--disabled',
    390
  );
});

// regression: numberlink-story-missing-next-puzzle
test('screens-games-numberlink-puzzle--next-puzzle regression numberlink-story-missing-next-puzzle', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-numberlink-puzzle--next-puzzle',
    390
  );
});

// regression: quoridor-competing-cell-chrome
test('screens-games-quoridor-classic--opening regression quoridor-competing-cell-chrome', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-classic--opening',
    390
  );
});

test('screens-games-quoridor-classic--rotate-wall-preview regression quoridor-split-wall-editing', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-classic--rotate-wall-preview',
    390
  );
});

test('screens-games-quoridor-hill--recover-wall-placement regression quoridor-split-wall-editing', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-hill--recover-wall-placement',
    390
  );
});

test('screens-games-quoridor-classic--precise-coordinates regression quoridor-wall-start-wording', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-classic--precise-coordinates',
    390
  );
});

test('screens-games-quoridor-hill--precise-coordinates regression quoridor-wall-start-wording', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-hill--precise-coordinates',
    390
  );
});

test('screens-games-quoridor-hill--reach-the-hill regression quoridor-finished-editing-clutter', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-hill--reach-the-hill',
    390
  );
});

test('screens-games-quoridor-classic--reach-opposite-edge regression quoridor-finished-editing-clutter', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-quoridor-classic--reach-opposite-edge',
    390
  );
});
