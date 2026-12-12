import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { spaceBarShown } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  liveSpacePillShown,
  ownSpaceCard,
  showSpacesTab,
  waitActiveSpace,
} from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { SHARED_SCREEN_MARK } from './game-navigation';
import { PUZZLE_RATING_SCALE } from './puzzle-fixtures';
import { POLL_MS, stripProbe, WAIT_MS } from './puzzle-screen-shared';

const HISTORY_HUB_MARK = 'game-history-home';

async function sharedScreenShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  for (const mark of Object.values(SHARED_SCREEN_MARK))
    if (await ui.get(mark).isVisible()) return true;
  return false;
}

const STATS_PLACE_MARK = {
  trend: 'chess-stats-trend',
  log: 'chess-stats-log',
} as const;

const STATS_PLACE_ROW = {
  trend: 'chess-stats-open-trend',
  log: 'chess-stats-open-log',
} as const;

async function statsPlaceShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  for (const mark of Object.values(STATS_PLACE_MARK))
    if (await ui.get(mark).isVisible()) return true;
  return false;
}

async function inSpaceSteeredByAnother(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  if (!(await spaceBarShown(ui))) return false;
  return (
    (await ui.get(Handles.spaceHostOffline).isVisible()) ||
    (await ui.get(Handles.spaceHostChoosesGame).isVisible())
  );
}

type StatsRoute = { space: boolean; ownSpace: boolean };

type StatsRouteContext = {
  readonly s: ProductHarness;
  readonly actorId: string;
  readonly gameId: string;
  readonly entered: StatsRoute;
  readonly ui: Driver;
};

type StatsRouteStep = {
  readonly applies: (context: StatsRouteContext) => Promise<boolean>;
  readonly act: (context: StatsRouteContext) => Promise<void>;
};

function tapWhenVisible(
  handleOf: (context: StatsRouteContext) => string
): StatsRouteStep {
  return {
    applies: (context) => context.ui.get(handleOf(context)).isVisible(),
    act: async (context) => {
      await context.ui.get(handleOf(context)).tap({ timeoutMs: WAIT_MS });
    },
  };
}

async function tapNavBack({ ui }: StatsRouteContext): Promise<void> {
  await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
}

const STATS_ROUTE_STEPS: readonly StatsRouteStep[] = [
  {
    applies: ({ s, actorId, entered }) =>
      entered.ownSpace
        ? Promise.resolve(false)
        : inSpaceSteeredByAnother(s, actorId),
    act: async ({ s, actorId, ui, entered }) => {
      entered.ownSpace = true;
      entered.space = true;
      await showSpacesTab(s, actorId);
      await ui.get(Handles.spaceStart).tap({ timeoutMs: WAIT_MS });
      await waitActiveSpace(s, actorId);
    },
  },
  tapWhenVisible(() => Handles.gameChoice('stats')),
  tapWhenVisible(() => Handles.gameChoice('history')),
  {
    applies: async ({ ui, s, actorId }) =>
      (await ui.get(Handles.chessPuzzlePlayScreen).isVisible()) ||
      (await ui.get(Handles.chessPuzzleSetup).isVisible()) ||
      (await statsPlaceShown(s, actorId)),
    act: tapNavBack,
  },
  {
    applies: ({ s, actorId }) => sharedScreenShown(s, actorId),
    act: tapNavBack,
  },
  tapWhenVisible(({ gameId }) => Handles.gameMenu(gameId)),
  {
    applies: ({ ui }) => spaceBarShown(ui),
    act: () => Promise.resolve(),
  },
  {
    applies: ({ s, actorId }) => liveSpacePillShown(s, actorId),
    act: async ({ s, actorId, ui }) => {
      const card = await ownSpaceCard(s, actorId);
      if (card !== null) await ui.get(card).tap({ timeoutMs: WAIT_MS });
    },
  },
  {
    applies: ({ ui }) => ui.get(Handles.navBack).isVisible(),
    act: tapNavBack,
  },
  {
    applies: ({ entered }) => Promise.resolve(!entered.space),
    act: async ({ s, actorId, ui, entered }) => {
      entered.space = true;
      const card = await ownSpaceCard(s, actorId);
      if (card === null) {
        await ui.get(Handles.spaceStart).tap({ timeoutMs: WAIT_MS });
        return;
      }
      await ui.get(card).tap({ timeoutMs: WAIT_MS });
      await waitActiveSpace(s, actorId);
    },
  },
];

async function stepTowardStats(
  s: ProductHarness,
  actorId: string,
  gameId: string,
  entered: StatsRoute
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.chessStatsElo).isVisible()) return true;
  const context: StatsRouteContext = { s, actorId, gameId, entered, ui };
  for (const step of STATS_ROUTE_STEPS) {
    if (!(await step.applies(context))) continue;
    await step.act(context);
    return false;
  }
  return false;
}

export const showGamePuzzleStats = scenarioAction({
  name: 'showGamePuzzleStats',
  act: async (s, actorId: string, gameId: string) => {
    const entered: StatsRoute = { space: false, ownSpace: false };
    await pollUntil(
      s,
      async () =>
        (await stepTowardStats(s, actorId, gameId, entered)) ? true : null,
      { maxMs: WAIT_MS * 2, stepMs: POLL_MS, description: 'the puzzle stats' }
    );
  },
});

export const openPuzzleStatsPlace = scenarioAction({
  name: 'openPuzzleStatsPlace',
  act: async (s, actorId: string, place: 'trend' | 'log') => {
    const ui = await actorUi(s, actorId);
    const mark = ui.get(STATS_PLACE_MARK[place]);
    if (await mark.isVisible()) return;
    if (!(await ui.get(Handles.chessStatsElo).isVisible()))
      await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
    await ui.get(STATS_PLACE_ROW[place]).tap({ timeoutMs: WAIT_MS });
    await mark.expect.visible({ timeoutMs: WAIT_MS });
  },
});

export async function isPuzzleStatsShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessStatsElo).isVisible();
}

export const leaveGamePuzzleStats = scenarioAction({
  name: 'leaveGamePuzzleStats',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    if (await statsPlaceShown(s, actorId)) {
      await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
      await ui
        .get(Handles.chessStatsElo)
        .expect.visible({ timeoutMs: WAIT_MS });
    }
    await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
    await pollUntil(
      s,
      async () => {
        if (await ui.get(Handles.gameChoice('puzzle')).isVisible()) return true;
        if (await ui.get(HISTORY_HUB_MARK).isVisible())
          await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
        return null;
      },
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: "the game's choices" }
    );
  },
});

async function readNumber(
  s: ProductHarness,
  actorId: string,
  handle: string
): Promise<number | null> {
  try {
    const ui = await actorUi(s, actorId);
    const raw = stripProbe(await ui.get(handle).text()).replace('%', '');
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function readStatsPuzzleRating(
  s: ProductHarness,
  actorId: string
): Promise<number | null> {
  return readNumber(s, actorId, Handles.chessStatsElo);
}

export async function readStatsFigures(s: ProductHarness, actorId: string) {
  return {
    played: await readNumber(s, actorId, Handles.chessStatsPlayed),
    solved: await readNumber(s, actorId, Handles.chessStatsSolved),
    accuracy: await readNumber(s, actorId, Handles.chessStatsAccuracy),
  };
}

export async function readStatsRatingLabel(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    return stripProbe(await ui.get(Handles.chessStatsElo).text());
  } catch {
    return null;
  }
}

const MAX_LISTED_ROWS = 1_000;

export async function readListedRows(
  ui: Driver,
  rowHandle: (index: number) => string
): Promise<(string | null)[]> {
  const texts: (string | null)[] = [];
  for (let index = 0; index < MAX_LISTED_ROWS; index += 1) {
    const row = ui.get(rowHandle(index));
    if (!(await row.isVisible())) return texts;
    texts.push(await row.text());
  }
  throw new Error(`more than ${String(MAX_LISTED_ROWS)} rows are listed`);
}

export async function readStatsRatingHistory(
  s: ProductHarness,
  actorId: string
): Promise<readonly number[]> {
  const ui = await actorUi(s, actorId);
  const texts = await readListedRows(ui, Handles.chessStatsRatingHistoryPoint);
  return texts.map((text) => Number.parseInt(stripProbe(text), 10));
}

export async function readStatsRatingDirections(
  s: ProductHarness,
  actorId: string
): Promise<readonly ('raised' | 'lowered')[]> {
  const ratings = await readStatsRatingHistory(s, actorId);
  return ratings.map((rating, index) =>
    rating > (ratings[index - 1] ?? PUZZLE_RATING_SCALE.start)
      ? 'raised'
      : 'lowered'
  );
}

export async function isGameLogEmpty(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return (
    (await ui.get(Handles.chessGameLogEmpty).isVisible()) ||
    (await ui.get('chess-stats-log-empty').isVisible())
  );
}

export async function readStatsRatedCount(
  s: ProductHarness,
  actorId: string
): Promise<number | null> {
  return readNumber(s, actorId, 'chess-stats-rated-count');
}

export async function readStatsLatestTitle(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    const node = ui.get('chess-stats-latest');
    if (!(await node.isVisible())) return null;
    if ((await node.attribute('data-puzzle')) !== puzzleId) return null;
    return stripProbe(await node.text());
  } catch {
    return null;
  }
}

export async function readGameLogTitle(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    const node = ui.get(Handles.chessGameLogRowTitle(puzzleId));
    if (!(await node.isVisible())) return null;
    return stripProbe(await node.text());
  } catch {
    return null;
  }
}

export type GameLogRow = {
  readonly title: string;
  readonly puzzleRating: number | null;
  readonly change: number | 'unrated' | null;
};

export async function readGameLogRow(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<GameLogRow | null> {
  const title = await readGameLogTitle(s, actorId, puzzleId);
  if (title === null) return null;
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessGameLogRowChange(puzzleId));
  const text = (await node.isVisible()) ? stripProbe(await node.text()) : '';
  const signed = /^([+\-−]?)(\d+)$/.exec(text);
  const rating = /(\d{3,4})\s*$/.exec(title)?.[1];
  return {
    title,
    puzzleRating: rating === undefined ? null : Number.parseInt(rating, 10),
    change:
      signed === null
        ? text.length > 0
          ? 'unrated'
          : null
        : (signed[1] === '+' || signed[1] === '' ? 1 : -1) *
          Number.parseInt(signed[2] ?? '0', 10),
  };
}
