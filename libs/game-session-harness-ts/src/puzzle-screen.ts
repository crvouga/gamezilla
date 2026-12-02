import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { spaceBarShown } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront, visible } from '@libs/harness-ts/observations';
import {
  reenterOwnSpace,
  waitActiveSpace,
} from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  HapticsPort,
  RecordingHaptics,
} from '@pkgs/device-shared-ts/haptics';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import {
  openFeedSetting,
  openPuzzleFeed,
  openPuzzleLine,
  readPuzzlePlace,
  showPuzzleHome,
  waitPuzzleFeedClosed,
  waitPuzzleFeedHub,
} from './puzzle-places';

const WAIT_MS = 15_000;
const POLL_MS = 250;
const INTERACTIVE_MS = 2_500;

export const PUZZLE_BOARD = Handles.chessPuzzleBoard;

function stripProbe(text: string | null | undefined): string {
  return (text ?? '').replace(/​/g, '').trim();
}

export type PuzzleProbe = {
  readonly status: string;
  readonly interactive: boolean;
  readonly solveIdx: number;
  readonly line: string;
  readonly next: string;
  readonly hintStage: string;
  readonly puzzleRating: number | null;
  readonly themes: readonly string[];
};

function parsePuzzleProbe(raw: string): PuzzleProbe | null {
  const parts = raw.split('|');
  if (parts.length < 6) return null;
  const field = (index: number, fallback = ''): string =>
    parts[index] ?? fallback;
  const puzzleRating = Number.parseInt(field(6), 10);
  return {
    status: field(0),
    interactive: field(1) === '1',
    solveIdx: Number.parseInt(field(2, '0'), 10),
    line: field(3),
    next: field(4),
    hintStage: field(5),
    puzzleRating: Number.isFinite(puzzleRating) ? puzzleRating : null,
    themes: field(7)
      .split(',')
      .filter((theme) => theme.length > 0),
  };
}

export async function readPuzzleProbe(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleProbe | null> {
  try {
    const ui = await actorUi(s, actorId);
    const raw = stripProbe(await ui.get(Handles.chessPuzzleTestDebug).text());
    return parsePuzzleProbe(raw);
  } catch {
    return null;
  }
}

export async function readPuzzleState(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPuzzleProbe(s, actorId))?.status ?? null;
}

export async function readPuzzleHelp(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPuzzleProbe(s, actorId))?.hintStage ?? null;
}

export async function readPuzzleBoardPosition(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    const position = stripProbe(
      await ui.get(Handles.chessPuzzleTestFen).text()
    );
    return position.length > 0 ? position : null;
  } catch {
    return null;
  }
}

export async function readPuzzleBoardFacing(
  s: ProductHarness,
  actorId: string
): Promise<'white' | 'black' | null> {
  try {
    const ui = await actorUi(s, actorId);
    const text = stripProbe(
      await ui.get(Handles.chessPuzzleBoardOrientation).text()
    );
    return text === 'white' || text === 'black' ? text : null;
  } catch {
    return null;
  }
}

export type PuzzleSuggestionSeen = {
  readonly by: string;
  readonly from: string;
  readonly to: string;
};

export type PuzzleWatchProbe = {
  readonly spectating: boolean;
  readonly role: 'host' | 'guest' | 'unknown';
  readonly statusKind: string;
  readonly clockMs: number | null;
  readonly suggestions: readonly PuzzleSuggestionSeen[];
};

function parseSuggestions(raw: string): readonly PuzzleSuggestionSeen[] {
  if (raw.length === 0) return [];
  return raw.split(',').flatMap((entry) => {
    const [by, cells] = entry.split(':');
    const [from, to] = cells?.split('-') ?? [];
    if (by === undefined || !from || !to) return [];
    return [{ by, from, to }];
  });
}

export async function readPuzzleWatch(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleWatchProbe | null> {
  try {
    const ui = await actorUi(s, actorId);
    const raw = stripProbe(
      await ui.get(Handles.chessPuzzleTestSpectator).text()
    );
    const fields: Record<string, string> = {};
    for (const part of raw.split(' ')) {
      const at = part.indexOf('=');
      if (at > 0) fields[part.slice(0, at)] = part.slice(at + 1);
    }
    const clock = fields['clock'];
    const role = fields['role'];
    return {
      spectating: fields['spectating'] === '1',
      role: role === 'host' || role === 'guest' ? role : 'unknown',
      statusKind: fields['kind'] ?? '',
      clockMs: clock !== undefined && clock !== '-' ? Number(clock) : null,
      suggestions: parseSuggestions(fields['recs'] ?? ''),
    };
  } catch {
    return null;
  }
}

export async function readPuzzleStatusKind(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPuzzleWatch(s, actorId))?.statusKind ?? null;
}

async function readPickField(
  s: ProductHarness,
  actorId: string,
  key: string
): Promise<string | undefined> {
  try {
    const ui = await actorUi(s, actorId);
    const controls =
      s.actors.get(actorId)?.browser?.documentControls(() => WAIT_MS) ?? ui;
    const raw = stripProbe(
      await controls.get(Handles.chessPuzzlePickStatus).text()
    );
    for (const token of raw.split(/\s+/))
      if (token.startsWith(`${key}=`)) return token.slice(key.length + 1);
    return undefined;
  } catch {
    return undefined;
  }
}

export async function readPuzzleOnBoard(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const value = await readPickField(s, actorId, 'active');
  return value === undefined || value === 'null' || value.length === 0
    ? null
    : value;
}

export async function isPuzzleAttemptRated(
  s: ProductHarness,
  actorId: string
): Promise<boolean | null> {
  const raw = await readPickField(s, actorId, 'rated');
  return raw === undefined ? null : raw === '1';
}

export async function readPuzzlePickState(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPickField(s, actorId, 'pickState')) ?? null;
}

export async function isPuzzleSolved(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const result = ui.get(Handles.chessPuzzleSummary);
  if (
    (await result.isVisible()) &&
    (await result.attribute('data-outcome')) === 'solved'
  )
    return true;
  return (await readPuzzleState(s, actorId)) === 'solved';
}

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

export async function readPuzzleBoardPair(
  s: ProductHarness,
  first: string,
  second: string
): Promise<{ readonly first: string | null; readonly second: string | null }> {
  await bringToFront(s, first);
  const firstPosition = await readPuzzleBoardPosition(s, first);
  await bringToFront(s, second);
  const secondPosition = await readPuzzleBoardPosition(s, second);
  return { first: firstPosition, second: secondPosition };
}

export async function isPuzzleExitOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.navBack).isVisible();
}

export async function isPuzzleScreenShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzlePlayScreen).isVisible();
}

export async function isPuzzleOfflineNoticeShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (await frame.isVisible()) await frame.layout();
  return ui.get(Handles.chessPuzzleOffline).isVisible();
}

export async function isEmptyFeedShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (await frame.isVisible()) await frame.layout();
  return ui.get(Handles.chessPuzzleEmptyPool).isVisible();
}

export async function isEmptyFeedForNoFailedAttempts(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  if (!(await isEmptyFeedShown(s, actorId))) return false;
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzleEmptyPoolNoFailed).isVisible();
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

export async function isPuzzleLimitShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (await frame.isVisible()) await frame.layout();
  return ui.get(Handles.chessPuzzleLimit).isVisible();
}

export async function isPuzzleLimitSignInOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  if (!(await isPuzzleLimitShown(s, actorId))) return false;
  const ui = await actorUi(s, actorId);
  const action = ui.get(`${Handles.chessPuzzleLimit}-action`);
  if (!(await action.isVisible())) return false;
  return (await action.text())?.trim() === 'Sign in';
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

export async function readPuzzleControls(s: ProductHarness, actorId: string) {
  const place = await readPuzzlePlace(s, actorId);
  return {
    retryOffered: await visible(s, actorId, [Handles.chessPuzzleActionRetry]),
    moveOnOffered:
      (await visible(s, actorId, [Handles.chessPuzzleActionNext])) ||
      (await visible(s, actorId, [Handles.chessPuzzleSummaryNext])),
    resultMoveOnOffered: await visible(s, actorId, [
      Handles.chessPuzzleSummaryNext,
    ]),
    resultShown: await visible(s, actorId, [Handles.chessPuzzleSummary]),
    feedSettingsOpen:
      place !== null &&
      (place.place === 'feed' || place.place.startsWith('feed-')),
  };
}

export async function readPuzzlePrompt(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    return stripProbe(await ui.get(Handles.chessPuzzleStatusLabel).text());
  } catch {
    return null;
  }
}

const MOVE_NUMBER = /^\d+(?:\.{1,3}|…)[\s\u00a0]+/;

export function moveChipText(text: string | null | undefined): string {
  return stripProbe(text).replace(MOVE_NUMBER, '');
}

export async function readPuzzleHighlightedMove(
  s: ProductHarness,
  actorId: string
): Promise<{ readonly index: number; readonly text: string } | null> {
  const ui = await actorUi(s, actorId);
  const probe = ui.get(Handles.chessPuzzleMovePlySelected);
  if (!(await probe.isVisible())) return null;
  const index = Number.parseInt(stripProbe(await probe.text()), 10);
  if (!Number.isFinite(index)) return null;
  const chip = ui.get(Handles.chessPuzzleMovePly(index));
  return { index, text: moveChipText(await chip.text()) };
}

export type ShownRatingChange = 'raised' | 'lowered' | 'unchanged' | 'unrated';

export async function readShownRatingChange(
  s: ProductHarness,
  actorId: string
): Promise<ShownRatingChange | null> {
  const ui = await actorUi(s, actorId);
  for (const handle of [
    Handles.chessPuzzleSummaryDelta,
    Handles.chessPuzzleFeedRatingChange,
  ]) {
    const node = ui.get(handle);
    if (!(await node.isVisible())) continue;
    const text = stripProbe(await node.text());
    const match = /^([+\-−])?(\d+)$/.exec(text);
    if (match === null) return text.length > 0 ? 'unrated' : null;
    if (match[2] === '0') return 'unchanged';
    return match[1] === '+' ? 'raised' : 'lowered';
  }
  const unrated = ui.get(Handles.chessPuzzleFeedUnratedLabel);
  return (await unrated.isVisible()) ? 'unrated' : null;
}

export async function isPuzzleUnratedShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzleFeedUnratedLabel).isVisible();
}

export async function isPuzzleOwnRatingShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleBoardElo);
  return (await node.isVisible()) && /\d/.test(stripProbe(await node.text()));
}

export async function isPuzzleThemesShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleFeedPuzzleThemes);
  return (await node.isVisible()) && stripProbe(await node.text()).length > 0;
}

function isRecordingHaptics(haptics: HapticsPort): haptics is RecordingHaptics {
  return (
    'calls' in haptics &&
    Array.isArray(haptics.calls) &&
    'clear' in haptics &&
    typeof haptics.clear === 'function'
  );
}

export async function readDeviceHaptics(
  s: ProductHarness,
  actorId: string
): Promise<readonly string[]> {
  const env = await s.harness.client(actorId);
  if (!isRecordingHaptics(env.haptics))
    throw new Error(`${actorId} does not record its haptics`);
  return [...env.haptics.calls];
}

export async function readPuzzleStartsLeft(
  s: ProductHarness,
  actorId: string
): Promise<number | null> {
  const ui = await actorUi(s, actorId);
  const node = ui.get('chess-puzzle-remaining-today');
  if (!(await node.isVisible())) return null;
  const text = await node.text().catch((error: unknown) => {
    if (error instanceof ElementNotFoundError) return null;
    throw error;
  });
  const match = text?.match(/^\s*(\d+)/);
  return match === null || match === undefined ? null : Number(match[1]);
}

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
