import { expect, test } from 'bun:test';
import {
  closePuzzleFeedSettingsNoWait,
  includePlayedPuzzles,
  openPuzzleFeedSettings,
  readFeedHistoryLabel,
  setPuzzleFeedTheme,
} from '@libs/game-session-harness-ts/puzzle-feed';
import { writeKnownPuzzlePool } from '@libs/game-session-harness-ts/puzzle-pool';
import { readPuzzleOnBoard } from '@libs/game-session-harness-ts/puzzle-probe';
import { openGamePuzzles } from '@libs/game-session-harness-ts/puzzle-screen';
import { isEmptyFeedShown } from '@libs/game-session-harness-ts/puzzle-screen-observations';
import { returnToTabs, signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { startSpace } from '@libs/spaces-harness-ts/space-actions';
import { matchStep } from '@pkgs/gherkin-shared-ts/registry';
import { openConformanceHarness } from '../conformance-world';
import '../steps/puzzle-feed.steps';
import { SOLO_COUNT_GAME } from './solo-count-game';

// regression: themed-pool-already-current-puzzle
test('the shared themed-pool precondition completes an already served solo puzzle', async () => {
  await using s = await openConformanceHarness();
  const id = SOLO_COUNT_GAME.shared.id;
  const puzzle = 'solo-count/two-twos';
  await s.apply(signInWithGoogle, 'alice');
  await s.apply(returnToTabs, 'alice');
  await s.apply(writeKnownPuzzlePool, id, [{ id: puzzle }]);
  await s.apply(startSpace, 'alice');
  await s.apply(openGamePuzzles, 'alice', id);
  expect(await s.read(readPuzzleOnBoard, 'alice')).toBe(puzzle);
  const world: HarnessWorld = {
    s,
    memo: new Map(),
    calls: [],
    ctx: {
      packageName: '@libs/games-harness-ts',
      featureUri: 'specs/games/puzzle-exhaust.feature',
      featureName: 'A themed feed',
      scenarioName: 'The matching puzzle is already served',
      scenarioLine: 1,
      tags: [],
      testId: 'solo-themed-current',
      variant: { id, label: SOLO_COUNT_GAME.label },
    },
  };
  const step = matchStep(
    "Alice has already played the pool's one puzzle with a theme of the game's known puzzle"
  );
  if (step.kind !== 'match') throw new Error(`Expected one step: ${step.kind}`);
  await step.definition.body(world, ...step.args);
  await s.apply(openPuzzleFeedSettings, 'alice');
  await s.apply(setPuzzleFeedTheme, 'alice', id, 'short');
  await s.apply(closePuzzleFeedSettingsNoWait, 'alice');
  await s.until((surf) => isEmptyFeedShown(surf, 'alice'), { maxMs: 20_000 });
  await s.apply(includePlayedPuzzles, 'alice');
  expect(await s.read(readPuzzleOnBoard, 'alice')).not.toBeNull();
  await s.apply(openPuzzleFeedSettings, 'alice');
  expect(await s.read(readFeedHistoryLabel, 'alice')).toBe('Any');
}, 120_000);
