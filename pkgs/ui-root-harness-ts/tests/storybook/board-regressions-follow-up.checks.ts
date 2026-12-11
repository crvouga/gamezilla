import { expect, test } from '../../storybook/browser-test';
import { verifyBoardRegression } from './board-regression-verifier';

test('screens-games-word-tiles-board--assign-a-blank 390 regression word-tiles-blank-assignment-context', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--assign-a-blank',
    390
  );
});

// regression: round8-word-tiles-desktop-workspace-overflow
test('screens-games-word-tiles-board--assign-a-blank 1440 regression word-tiles-blank-assignment-context', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--assign-a-blank',
    1440
  );
});

test('screens-games-word-tiles-puzzle--enlarged-blank 390 regression word-tiles-blank-assignment-context', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--enlarged-blank',
    390
  );
});

test('screens-games-word-tiles-puzzle--enlarged-blank 1440 regression word-tiles-blank-assignment-context', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--enlarged-blank',
    1440
  );
});

test('screens-games-word-tiles-board--enlarged-coordinates 390 regression word-tiles-region-purpose-hidden', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--enlarged-coordinates',
    390
  );
});

test('screens-games-word-tiles-puzzle--enlarged-blank 390 regression word-tiles-puzzle-preview-shortfall', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-puzzle--enlarged-blank',
    390
  );
});

test('screens-games-battleship-setup--spatial-region-selection 390 regression battleship-round8-spatial-placement', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--spatial-region-selection',
    390
  );
});

test('screens-games-battleship-setup--spatial-region-selection 1440 regression battleship-round8-spatial-placement', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--spatial-region-selection',
    1440
  );
});

// regression: battleship-round8-spatial-target-context
test('screens-games-battleship-board--correct-target-before-firing 390 regression battleship-round8-spatial-target-context', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-board--correct-target-before-firing',
    390
  );
});

// regression: battleship-round8-spatial-target-context
test('screens-games-battleship-board--correct-target-before-firing 1440 regression battleship-round8-spatial-target-context', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-board--correct-target-before-firing',
    1440
  );
});

// regression: light-cycles-steer-up-wide-story
test('screens-games-light-cycles-stage--steer-up regression light-cycles-steer-up-wide-story', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-light-cycles-stage--steer-up',
    1440
  );
});

// regression: sokoban-blocked-move-wide-story
test('screens-games-sokoban-puzzle--blocked-move regression sokoban-blocked-move-wide-story', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-sokoban-puzzle--blocked-move',
    1440
  );
});

// regression: solved-pack-story-completion
test('screens-games-numberlink-puzzle--solved regression solved-pack-story-completion', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-numberlink-puzzle--solved',
    1440
  );
  await verifyBoardRegression(
    page,
    'screens-games-sokoban-puzzle--solved',
    1440
  );
});

// regression: round8-merged-phone-workspace-overflow
test('screens-games-word-tiles-board--assign-a-blank regression round8-merged-phone-workspace-overflow', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-word-tiles-board--assign-a-blank',
    390
  );
});

// regression: round8-placement-overview-flex-height
test('screens-games-battleship-setup--spatial-region-selection regression round8-placement-overview-flex-height', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--spatial-region-selection',
    1440
  );
});

// regression: round8-quad-desktop-participant-assertion
test('screens-games-light-cycles-stage--quad-steering regression round8-quad-desktop-participant-assertion', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-light-cycles-stage--quad-steering',
    1440
  );
});

// regression: profile-leaderboard-retry-shell-buttons
test('profile-match-leaderboard--failed retry with app shell', async ({
  page,
}) => {
  await verifyBoardRegression(page, 'profile-match-leaderboard--failed', 1440);
  await expect(page.getByTestId('profile-match-leaderboard')).toBeVisible();
  await expect(page.getByTestId('tab-spaces')).toBeVisible();
});

// regression: game-result-close-overlaps-first-action
test('screens-games-battleship-board--won 390 regression game-result-close-overlaps-first-action', async ({
  page,
}) => {
  await verifyBoardRegression(page, 'screens-games-battleship-board--won', 390);
});

// regression: battleship-setup-story-unscrollable
test('screens-games-battleship-setup--empty 390 regression battleship-setup-story-unscrollable', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-battleship-setup--empty',
    390
  );
});

// regression: light-cycles-camera-picker-under-inspection-surface
test('screens-games-light-cycles-stage--watching 390 regression light-cycles-camera-picker-under-inspection-surface', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'screens-games-light-cycles-stage--watching',
    390
  );
});

// regression: toast-dismiss-clipped-by-short-alert
test('templates-matchmaking-game--fixed-stage-notice 1440 regression toast-dismiss-clipped-by-short-alert', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'templates-matchmaking-game--fixed-stage-notice',
    1440
  );
});

// regression: word-tiles-workspace-cells-under-touch-size
test('games-word-tiles-workspace--in-play 1440 regression word-tiles-workspace-cells-under-touch-size', async ({
  page,
}) => {
  await verifyBoardRegression(
    page,
    'games-word-tiles-workspace--in-play',
    1440
  );
});
