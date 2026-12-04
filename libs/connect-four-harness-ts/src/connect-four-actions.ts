import { decodeConnectFour } from '@libs/connect-four-shared-ts/connect-four';
import type { GameSessionSeat } from '@libs/game-session-harness-ts/game-session-lineup';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import {
  GAME_SESSION_BOARD,
  playOnGameSessionBoard,
} from '@libs/game-session-harness-ts/game-session-moves';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { chooseGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { present } from '@pkgs/assert-root-shared-ts/present';

const COLUMNS = 7;
const CELLS = 42;
const column = (index: number) => `${GAME_SESSION_BOARD}-column-${index + 1}`;

export type ConnectFourSetup = {
  readonly host?: string;
  readonly red?: GameSessionSeat;
  readonly yellow?: GameSessionSeat;
  readonly ready?: boolean;
  readonly active?: boolean;
  readonly moves?: readonly number[];
  readonly watchers?: readonly string[];
};

export const establishConnectFour = scenarioAction({
  name: 'establishConnectFour',
  act: async (s, options: ConnectFourSetup = {}) => {
    await Promise.resolve(
      establishGameSession.act(s, 'connect-four', {
        ...(options.host === undefined ? {} : { host: options.host }),
        ...(options.red === undefined ? {} : { first: options.red }),
        ...(options.yellow === undefined ? {} : { second: options.yellow }),
        ...(options.ready === undefined ? {} : { ready: options.ready }),
        ...(options.active === undefined ? {} : { active: options.active }),
        ...(options.watchers === undefined
          ? {}
          : { watchers: options.watchers }),
        moves: (options.moves ?? []).map(String),
      })
    );
  },
});

export const dropConnectFour = scenarioAction({
  name: 'dropConnectFour',
  act: async (s, actor: string, index: number, keyboard = false) => {
    const ui = await actorUi(s, actor);
    const game = (await readGameSessionScreen(s, actor))?.current;
    if (game === null || game === undefined)
      throw new Error('No Connect Four game');
    const target = ui.get(column(index));
    if (
      Number.isInteger(index) &&
      index >= 0 &&
      index < COLUMNS &&
      (await target.attribute('aria-disabled')) === 'false'
    ) {
      await playOnGameSessionBoard(s, actor, async () => {
        if (keyboard) await target.key('enter');
        else await target.tap();
        return 'made';
      });
      return;
    }
    await chooseGameSession(s, actor, {
      operation: 'move',
      uci: String(index),
      ply: game.moves.length,
    });
  },
});

export const clickConnectFourColumn = scenarioAction({
  name: 'clickConnectFourColumn',
  act: async (s, actor: string, index: number) => {
    const ui = await actorUi(s, actor);
    await playOnGameSessionBoard(s, actor, async () => {
      await ui.get(column(index)).tap();
      return 'made';
    });
  },
});

export const previewConnectFour = scenarioAction({
  name: 'previewConnectFour',
  act: async (s, actor: string, index: number) => {
    const ui = await actorUi(s, actor);
    await ui.get(column(index)).key('arrowRight');
    await ui.key('arrowLeft');
  },
});

export const preferConnectFourReducedMotion = scenarioAction({
  name: 'preferConnectFourReducedMotion',
  act: async (s, actor: string) => {
    await present(
      s.actors.get(actor),
      's.actors.get(actor)'
    ).device.setReducedMotion(true);
  },
});

export async function countWinningCells(
  readWinning: (cell: number) => Promise<string | null>
): Promise<number> {
  let winningShown = 0;
  for (let cell = 0; cell < CELLS; cell++) {
    if ((await readWinning(cell)) === 'true') winningShown += 1;
  }
  return winningShown;
}

function parseBoardCells(cells: string | null): number[] {
  if (cells === null) return [];
  const parsed: unknown = JSON.parse(cells);
  if (!Array.isArray(parsed) || !parsed.every(isCellValue))
    throw new Error('Connect Four board cells are malformed');
  return parsed;
}

function isCellValue(value: unknown): value is number {
  return typeof value === 'number';
}

export async function connectFourView(s: ProductHarness, actor = 'alice') {
  const screen = await readGameSessionScreen(s, actor);
  if (screen?.current === undefined || screen.current === null)
    throw new Error('No Connect Four board');
  const ui = await actorUi(s, actor);
  const cells = await ui.get(GAME_SESSION_BOARD).attribute('data-cells');
  const winningShown = await countWinningCells((cell) =>
    ui.get(`${GAME_SESSION_BOARD}-cell-${cell}`).attribute('data-winning')
  );
  return {
    ...screen,
    winningShown,
    board: parseBoardCells(cells),
    game: decodeConnectFour(screen.position),
    preview: Number(
      await ui.get(GAME_SESSION_BOARD).attribute('data-preview-cell')
    ),
  };
}

export async function connectFourColumn(
  s: ProductHarness,
  actor: string,
  index: number
) {
  const node = (await actorUi(s, actor)).get(column(index));
  return {
    full: await node.attribute('data-full'),
    disabled: await node.attribute('aria-disabled'),
    label: await node.attribute('aria-label'),
  };
}

export async function connectFourStatus(s: ProductHarness, actor: string) {
  return (await actorUi(s, actor)).get('game-session-status').text();
}

export async function connectFourBoardDescription(
  s: ProductHarness,
  actor: string
) {
  return (await actorUi(s, actor)).get(GAME_SESSION_BOARD).text();
}

export const CONNECT_FOUR_ACTIONS = [
  establishConnectFour,
  dropConnectFour,
  clickConnectFourColumn,
  previewConnectFour,
  preferConnectFourReducedMotion,
];
