import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { spaceBarShown } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront, visible } from '@libs/harness-ts/observations';
import {
  reenterOwnSpace,
  waitActiveSpace,
} from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  openFeedSetting,
  openPuzzleFeed,
  openPuzzleLine,
  readPuzzlePlace,
  showPuzzleHome,
  waitPuzzleFeedClosed,
  waitPuzzleFeedHub,
} from './puzzle-places';
import {
  type PuzzleProbe,
  readPickField,
  readPuzzleHelp,
  readPuzzleOnBoard,
  readPuzzleProbe,
  readPuzzleState,
} from './puzzle-probe';
import {
  isEmptyFeedShown,
  isPuzzleLimitShown,
  isPuzzleOfflineNoticeShown,
} from './puzzle-screen-observations';
import {
  INTERACTIVE_MS,
  POLL_MS,
  PUZZLE_BOARD,
  WAIT_MS,
} from './puzzle-screen-shared';

export async function waitPuzzleState(
  s: ProductHarness,
  actorId: string,
  state: string
): Promise<void> {
  await pollUntil(
    s,
    async () => ((await readPuzzleState(s, actorId)) === state ? true : null),
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: `puzzle ${state}` }
  );
}

export async function waitPuzzleHelp(
  s: ProductHarness,
  actorId: string,
  help: string
): Promise<void> {
  await pollUntil(
    s,
    async () => ((await readPuzzleHelp(s, actorId)) === help ? true : null),
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: `help ${help}` }
  );
}

export async function waitSolverMayMove(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleProbe> {
  return pollUntil(
    s,
    async () => {
      const probe = await readPuzzleProbe(s, actorId);
      return probe?.status === 'solving' && probe.interactive ? probe : null;
    },
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the solver may move' }
  );
}

async function boardReadyNow(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (!(await frame.isVisible())) return false;
  await frame.layout();
  const board = ui.get(PUZZLE_BOARD);
  if (!(await board.isVisible())) return false;
  await board.layout();
  return true;
}

async function resultShownNow(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzleSummary).isVisible();
}

async function waitBoardReady(s: ProductHarness, actorId: string) {
  await pollUntil(
    s,
    async () =>
      (await resultShownNow(s, actorId)) || (await boardReadyNow(s, actorId))
        ? true
        : null,
    { maxMs: WAIT_MS, description: 'the puzzle board' }
  );
}

async function waitBoardSettled(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  await waitBoardReady(s, actorId);
  return pollUntil(
    s,
    async () => {
      const probe = await readPuzzleProbe(s, actorId);
      return probe !== null && (probe.interactive || probe.status !== 'solving')
        ? true
        : null;
    },
    { maxMs: INTERACTIVE_MS, stepMs: POLL_MS, description: 'board settled' }
  ).then(
    () => true,
    () => false
  );
}

export async function pressEmptyFeedAction(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await pollUntil(
    s,
    async () => ((await isEmptyFeedShown(s, actorId)) ? true : null),
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the empty feed' }
  );
  const ui = await actorUi(s, actorId);
  await ui
    .get(`${Handles.chessPuzzleEmptyPool}-action`)
    .tap({ timeoutMs: WAIT_MS });
}

async function openPuzzleChoice(
  s: ProductHarness,
  actorId: string,
  gameId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.chessPuzzlePlayScreen).isVisible()) return;
  if (!(await ui.get(Handles.gameChoice('puzzle')).isVisible())) {
    await ui.get(Handles.gameMenu(gameId)).tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.gameChoice('puzzle'))
      .expect.visible({ timeoutMs: WAIT_MS });
  }
  await ui.get(Handles.gameChoice('puzzle')).tap({ timeoutMs: WAIT_MS });
}

export const openGamePuzzles = scenarioAction({
  name: 'openGamePuzzles',
  act: async (s, actorId: string, gameId: string) => {
    await waitActiveSpace(s, actorId);
    await openPuzzleChoice(s, actorId, gameId);
    const ui = await actorUi(s, actorId);
    await ui
      .get(Handles.chessPuzzlePlayScreen)
      .expect.visible({ timeoutMs: WAIT_MS });
    await waitBoardSettled(s, actorId);
  },
});

export const openGamePuzzlesNoWait = scenarioAction({
  name: 'openGamePuzzlesNoWait',
  act: (s, actorId: string, gameId: string) =>
    openPuzzleChoice(s, actorId, gameId),
});

export const leavePuzzleForGameChoices = scenarioAction({
  name: 'leavePuzzleForGameChoices',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await showPuzzleHome(s, actorId);
    await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.gameChoice('puzzle'))
      .expect.visible({ timeoutMs: WAIT_MS });
  },
});

async function stepTowardPuzzles(
  s: ProductHarness,
  actorId: string
): Promise<true | null> {
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.chessPuzzlePlayScreen).isVisible()) return true;
  const puzzle = ui.get(Handles.gameChoice('puzzle'));
  if (await puzzle.isVisible()) {
    await puzzle.tap({ timeoutMs: WAIT_MS });
    return null;
  }
  if (await ui.get(Handles.navBack).isVisible()) {
    await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
    return null;
  }
  if (!(await spaceBarShown(ui))) await reenterOwnSpace(s, actorId);
  return null;
}

export const goBackToGamePuzzles = scenarioAction({
  name: 'goBackToGamePuzzles',
  act: async (s, actorId: string) => {
    await pollUntil(s, () => stepTowardPuzzles(s, actorId), {
      maxMs: WAIT_MS,
      description: `${actorId} back at the puzzles`,
    });
    const shown = await pollUntil(
      s,
      async () => {
        if (await isPuzzleLimitShown(s, actorId)) return 'notice';
        if (await isPuzzleOfflineNoticeShown(s, actorId)) return 'notice';
        if (await resultShownNow(s, actorId)) return 'board';
        return (await boardReadyNow(s, actorId)) ? 'board' : null;
      },
      { maxMs: WAIT_MS, description: 'the puzzles, or why not' }
    );
    if (shown === 'board') await waitBoardSettled(s, actorId);
  },
});

export type PuzzleView = 'Board' | 'GameChoices' | 'GameChoice' | 'Elsewhere';

export async function readPuzzleView(
  s: ProductHarness,
  actorId: string,
  gameId: string
): Promise<PuzzleView> {
  await bringToFront(s, actorId);
  if (await visible(s, actorId, [Handles.chessPuzzlePlayScreen]))
    return 'Board';
  if (await visible(s, actorId, [Handles.gameChoice('puzzle')]))
    return 'GameChoices';
  if (await visible(s, actorId, [Handles.gameMenu(gameId)]))
    return 'GameChoice';
  return 'Elsewhere';
}

async function tapControl(
  s: ProductHarness,
  actorId: string,
  handle: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (!(await ui.get(handle).isVisible())) await showPuzzleHome(s, actorId);
  await ui.get(handle).expect.visible({ timeoutMs: WAIT_MS });
  await ui.get(handle).tap({ timeoutMs: WAIT_MS });
}

export async function closeResultPanel(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (!(await ui.get(Handles.chessPuzzleSummary).isVisible())) return;
  await ui.get(Handles.chessPuzzleSummaryClose).tap({ timeoutMs: WAIT_MS });
  await ui
    .get(Handles.chessPuzzleSummary)
    .expect.hidden({ timeoutMs: WAIT_MS });
}

async function nextPuzzleControl(
  s: ProductHarness,
  actorId: string
): Promise<string> {
  const ui = await actorUi(s, actorId);
  return (await ui.get(Handles.chessPuzzleSummaryNext).isVisible())
    ? Handles.chessPuzzleSummaryNext
    : Handles.chessPuzzleActionNext;
}

export async function showPuzzleBoard(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const here = await readPuzzlePlace(s, actorId);
  if (here === null || here.stage !== 'playing' || here.place === 'play')
    return;
  await showPuzzleHome(s, actorId);
}

export const takePuzzleHint = scenarioAction({
  name: 'takePuzzleHint',
  act: async (s, actorId: string) => {
    await tapControl(s, actorId, Handles.chessPuzzleActionHint);
    await waitPuzzleHelp(s, actorId, 'highlight');
  },
});

export const takeSecondPuzzleHint = scenarioAction({
  name: 'takeSecondPuzzleHint',
  act: async (s, actorId: string) => {
    await tapControl(s, actorId, Handles.chessPuzzleActionHint);
    await waitPuzzleHelp(s, actorId, 'solution');
  },
});

export const showPuzzleSolution = scenarioAction({
  name: 'showPuzzleSolution',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await showPuzzleBoard(s, actorId);
    const solution = ui.get(Handles.chessPuzzleActionSolution);
    if (await solution.isVisible()) {
      await solution.tap({ timeoutMs: WAIT_MS });
    } else {
      const hint = ui.get(Handles.chessPuzzleActionHint);
      for (let press = 0; press < 3; press++) {
        if ((await readPuzzleState(s, actorId)) === 'revealed') break;
        await hint.tap({ timeoutMs: WAIT_MS });
      }
    }
    await waitPuzzleState(s, actorId, 'revealed');
  },
});

export const skipGamePuzzle = scenarioAction({
  name: 'skipGamePuzzle',
  act: async (s, actorId: string) => {
    await tapControl(s, actorId, Handles.chessPuzzleActionSkip);
    await waitPuzzleState(s, actorId, 'skipped');
  },
});

export const retryGamePuzzle = scenarioAction({
  name: 'retryGamePuzzle',
  act: async (s, actorId: string) => {
    await closeResultPanel(s, actorId);
    await tapControl(s, actorId, Handles.chessPuzzleActionRetry);
    await waitPuzzleState(s, actorId, 'solving');
    await waitBoardSettled(s, actorId);
  },
});

export const retryGamePuzzleIfOffered = scenarioAction({
  name: 'retryGamePuzzleIfOffered',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    const retry = ui.get(Handles.chessPuzzleActionRetry);
    if (await retry.isVisible()) await retry.tap();
  },
});

export async function waitNextPuzzle(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await pollUntil(
    s,
    async () =>
      (await readPuzzleOnBoard(s, actorId)) !== null &&
      (await readPickField(s, actorId, 'loading')) === '0'
        ? true
        : null,
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the next puzzle' }
  );
  await waitBoardSettled(s, actorId);
}

async function waitPuzzleReplaced(
  s: ProductHarness,
  actorId: string,
  previous: string | null
): Promise<void> {
  if (previous === null) return;
  await pollUntil(
    s,
    async () => {
      const shown = await readPuzzleOnBoard(s, actorId);
      return shown !== null && shown !== previous ? true : null;
    },
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'a different puzzle' }
  ).catch(() => undefined);
}

export const moveOnToNextPuzzle = scenarioAction({
  name: 'moveOnToNextPuzzle',
  act: async (s, actorId: string) => {
    const previous = await readPuzzleOnBoard(s, actorId);
    await tapControl(s, actorId, await nextPuzzleControl(s, actorId));
    await waitPuzzleReplaced(s, actorId, previous);
    await waitNextPuzzle(s, actorId);
  },
});

export const moveOnWithoutWaiting = scenarioAction({
  name: 'moveOnWithoutWaiting',
  act: async (s, actorId: string) =>
    tapControl(s, actorId, await nextPuzzleControl(s, actorId)),
});

export const askForNextPuzzle = scenarioAction({
  name: 'askForNextPuzzle',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    const next = ui.get(await nextPuzzleControl(s, actorId));
    if (await next.isVisible()) await next.tap({ timeoutMs: WAIT_MS });
  },
});

export const askForNextPuzzleTwice = scenarioAction({
  name: 'askForNextPuzzleTwice',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui
      .get(await nextPuzzleControl(s, actorId))
      .tap({ timeoutMs: WAIT_MS });
    const again = ui.get(await nextPuzzleControl(s, actorId));
    if (await again.isVisible()) await again.tap({ timeoutMs: WAIT_MS });
    await waitNextPuzzle(s, actorId);
  },
});

export const stepThroughPuzzleLine = scenarioAction({
  name: 'stepThroughPuzzleLine',
  act: async (s, actorId: string, direction: 'back' | 'forward') => {
    await openPuzzleLine(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.chessPuzzleMoveNav(direction)).tap();
    await s.session.waitForIdle();
  },
});

export const choosePuzzleLineMove = scenarioAction({
  name: 'choosePuzzleLineMove',
  act: async (s, actorId: string, move: number) => {
    if ((await readPuzzleProbe(s, actorId))?.solveIdx === move) return;
    await openPuzzleLine(s, actorId);
    const ui = await actorUi(s, actorId);
    const target =
      move === 0
        ? Handles.chessPuzzleMoveNav('start')
        : Handles.chessPuzzleMovePly(move - 1);
    await ui.get(target).tap({
      timeoutMs: WAIT_MS,
    });
    await s.session.waitForIdle();
  },
});

export const advancePuzzlesAfterASecond = scenarioAction({
  name: 'advancePuzzlesAfterASecond',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await openPuzzleFeed(s, actorId);
    await openFeedSetting(s, actorId, 'feed-advance');
    await ui
      .get(Handles.chessPuzzleFeedAutoAdvanceSegment('after1s'))
      .tap({ timeoutMs: WAIT_MS });
    await waitPuzzleFeedHub(s, actorId);
    await ui.get(Handles.chessPuzzleFeedDone).tap({ timeoutMs: WAIT_MS });
    await waitPuzzleFeedClosed(s, actorId);
  },
});

export const showPuzzleLine = scenarioAction({
  name: 'showPuzzleLine',
  act: openPuzzleLine,
});

export const showPuzzleStageHome = scenarioAction({
  name: 'showPuzzleStageHome',
  act: async (s, actorId: string) => {
    await showPuzzleHome(s, actorId);
  },
});

export const PUZZLE_SCREEN_ACTIONS = [
  showPuzzleLine,
  showPuzzleStageHome,
  openGamePuzzles,
  openGamePuzzlesNoWait,
  moveOnWithoutWaiting,
  leavePuzzleForGameChoices,
  goBackToGamePuzzles,
  takePuzzleHint,
  takeSecondPuzzleHint,
  showPuzzleSolution,
  skipGamePuzzle,
  retryGamePuzzle,
  retryGamePuzzleIfOffered,
  moveOnToNextPuzzle,
  askForNextPuzzle,
  askForNextPuzzleTwice,
  stepThroughPuzzleLine,
  choosePuzzleLineMove,
  advancePuzzlesAfterASecond,
];
