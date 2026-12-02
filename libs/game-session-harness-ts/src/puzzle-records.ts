import { inPuzzleNamespace } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { spaceBarShown } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql } from '@libs/harness-ts/identity';
import { writeServerFixture } from '@libs/harness-ts/write-server-fixture';
import {
  liveSpacePillShown,
  ownSpaceCard,
  showSpacesTab,
  waitActiveSpace,
} from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { DriverKey } from '@pkgs/ui-testing-root-shared-ts/keys';
import { SHARED_SCREEN_MARK } from './game-navigation';
import { PUZZLE_RATING_SCALE } from './puzzle-fixtures';
import { moveChipText } from './puzzle-screen';

const WAIT_MS = 15_000;
const POLL_MS = 250;

function stripProbe(text: string | null | undefined): string {
  return (text ?? '').replace(/​/g, '').trim();
}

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
      await ui.get(Handles.spaceCreate).tap({ timeoutMs: WAIT_MS });
      await waitActiveSpace(s, actorId);
    },
  },
  tapWhenVisible(() => Handles.gameChoice('stats')),
  tapWhenVisible(() => Handles.gameChoice('history')),
  {
    applies: async ({ ui, s, actorId }) =>
      (await ui.get(Handles.chessPuzzlePlayScreen).isVisible()) ||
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
        await ui.get(Handles.spaceCreate).tap({ timeoutMs: WAIT_MS });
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

async function readListedRows(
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

export type PuzzleReviewProbe = {
  readonly move: number;
  readonly of: number;
  readonly animated: boolean;
};

export async function readPuzzleReview(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleReviewProbe | null> {
  try {
    const ui = await actorUi(s, actorId);
    const parts = stripProbe(
      await ui.get(Handles.chessPuzzleReviewTest).text()
    ).split('|');
    if (parts.length < 4) return null;
    const move = Number.parseInt(parts[0] ?? '', 10);
    const of = Number.parseInt(parts[1] ?? '', 10);
    if (!Number.isFinite(move) || !Number.isFinite(of)) return null;
    return { move, of, animated: parts[2] === '1' };
  } catch {
    return null;
  }
}

export async function readPuzzleReviewPosition(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    const position = stripProbe(
      await ui.get(Handles.chessPuzzleReviewTestFen).text()
    );
    return position.length > 0 ? position : null;
  } catch {
    return null;
  }
}

export async function readPuzzleReviewMoves(
  s: ProductHarness,
  actorId: string
): Promise<readonly string[]> {
  const ui = await actorUi(s, actorId);
  const texts = await readListedRows(ui, Handles.chessPuzzleMovePly);
  return texts.map((text) => moveChipText(text));
}

export async function readPuzzleReviewHighlight(
  s: ProductHarness,
  actorId: string
): Promise<number | null> {
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleMovePlySelected);
  if (!(await node.isVisible())) return null;
  const index = Number.parseInt(stripProbe(await node.text()), 10);
  return Number.isFinite(index) ? index + 1 : null;
}

export const openPuzzleReviewFromLog = scenarioAction({
  name: 'openPuzzleReviewFromLog',
  act: async (s, actorId: string, puzzleId: string) => {
    const ui = await actorUi(s, actorId);
    await Promise.resolve(openPuzzleStatsPlace.act(s, actorId, 'log'));
    await ui.get(Handles.chessGameLogRow(puzzleId)).tap({ timeoutMs: WAIT_MS });
    const frame = ui.get(Handles.chessPuzzleBoardFrame);
    const board = ui.get(Handles.chessPuzzleReviewBoard);
    await pollUntil(
      s,
      async () => {
        if (await frame.isVisible()) await frame.layout();
        if (!(await board.isVisible())) return null;
        const review = await readPuzzleReview(s, actorId);
        return review !== null && review.of > 0 ? true : null;
      },
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the review' }
    );
  },
});

export type ReviewControl = 'start' | 'back' | 'forward' | 'end';

export const useReviewControl = scenarioAction({
  name: 'useReviewControl',
  act: async (s, actorId: string, control: ReviewControl) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.chessPuzzleMoveNav(control)).tap({
      timeoutMs: WAIT_MS,
    });
    await s.session.waitForIdle();
  },
});

export const chooseReviewMove = scenarioAction({
  name: 'chooseReviewMove',
  act: async (s, actorId: string, move: number) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.chessPuzzleMovePly(move - 1)).tap({
      timeoutMs: WAIT_MS,
    });
    await s.session.waitForIdle();
  },
});

export const pressReviewKey = scenarioAction({
  name: 'pressReviewKey',
  act: async (s, actorId: string, key: DriverKey) => {
    const ui = await actorUi(s, actorId);
    await ui.key(key);
    await s.session.waitForIdle();
  },
});

export const flickReview = scenarioAction({
  name: 'flickReview',
  act: async (s, actorId: string, direction: 'back' | 'forward') => {
    const ui = await actorUi(s, actorId);
    const board = ui.get(Handles.chessPuzzleReviewBoard);
    await board.layout();
    const from = direction === 'forward' ? 0.85 : 0.15;
    const to = direction === 'forward' ? 0.15 : 0.85;
    await board.drag(
      { xRatio: from, yRatio: 0.5 },
      { xRatio: to, yRatio: 0.5 }
    );
    await s.session.waitForIdle();
  },
});

export const retireCataloguePuzzle = scenarioAction({
  name: 'retireCataloguePuzzle',
  act: async (s, puzzleId: string) => {
    await writeServerFixture(s, GAME_PUZZLE_SUB.topicMap, async (db) => {
      await db.run(sql`
        UPDATE chess_puzzles
        SET deleted_at = ${new Date(s.harness.clock.now()).toISOString()}
        WHERE id = ${puzzleId}
      `);
    });
  },
});

export async function isPuzzleRetiredOnDevice(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<boolean> {
  const db = actorLocalSql(s, actorId);
  if (db === null) return false;
  const rows = await db.query(sql<{ readonly deleted_at: string | null }>`
    SELECT deleted_at FROM chess_puzzles WHERE id = ${puzzleId} LIMIT 1
  `);
  return rows[0] !== undefined && rows[0].deleted_at !== null;
}

export async function hasPlayedPuzzle(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<boolean> {
  const db = actorLocalSql(s, actorId);
  if (db === null) throw new Error(`${actorId} has no device database`);
  const rows = await db.query(sql<{ readonly n: number }>`
    SELECT COUNT(*) AS n FROM chess_puzzle_interactions
    WHERE puzzle_id = ${puzzleId} AND deleted_at IS NULL
  `);
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function readCataloguePuzzles(
  s: ProductHarness,
  namespace: string
): Promise<readonly string[]> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly id: string;
  }>`
    SELECT id FROM chess_puzzles WHERE deleted_at IS NULL ORDER BY id ASC
  `);
  return rows
    .map((row) => row.id)
    .filter((id) => inPuzzleNamespace(id, namespace));
}

export const PUZZLE_RECORD_ACTIONS = [
  showGamePuzzleStats,
  openPuzzleStatsPlace,
  leaveGamePuzzleStats,
  openPuzzleReviewFromLog,
  useReviewControl,
  chooseReviewMove,
  pressReviewKey,
  flickReview,
  retireCataloguePuzzle,
];
