import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { pressBackUntilVisible } from '@libs/harness-ts/driver-gestures';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  atTabShell,
  check,
  hostSpace,
  JOURNEY_WAIT_MS,
  settlesWithin,
  tap,
} from './journey-gestures';
import type { JourneyHost } from './journey-types';
import {
  retirePreviousMultiplayer,
  stopMultiplayerSpace,
} from './multiplayer-search-recovery';
import { chooseMultiplayerTimeControl } from './multiplayer-time-control-gesture';

async function showsAnotherGame(ui: Driver): Promise<boolean> {
  if (!(await ui.get('multiplayer-game').isVisible())) return false;
  const position = await ui.get('multiplayer-game').attribute('data-fen');
  return TURN_GAMES.games.some(
    (game) =>
      game.rules.id !== 'chess' &&
      position !== null &&
      game.rules.recognizes(position)
  );
}

export async function openMultiplayerJourney(ui: Driver): Promise<void> {
  await atTabShell(ui);
  if (
    (await showsAnotherGame(ui)) ||
    (!(await ui.get('game-choice-multiplayer').isVisible()) &&
      !(await ui.get('multiplayer-game').isVisible()))
  ) {
    await hostSpace(ui);
    await tap(ui, 'game-menu-chess');
  } else if (await ui.get('game-choice-multiplayer').isVisible()) {
    await pressBackUntilVisible(ui, 'game-menu-chess', JOURNEY_WAIT_MS);
    await tap(ui, 'game-menu-chess');
  } else {
    return;
  }
  await tap(ui, 'game-choice-multiplayer');
}

const FIND_ATTEMPTS = 3;

export async function tapFindOpponent(ui: Driver): Promise<void> {
  for (let attempt = 1; attempt <= FIND_ATTEMPTS; attempt += 1) {
    await ui.get('multiplayer-find').expect.visible({
      timeoutMs: JOURNEY_WAIT_MS,
    });
    await ui.get('multiplayer-offline').expect.hidden({
      timeoutMs: JOURNEY_WAIT_MS,
    });
    await tap(ui, 'multiplayer-find');
    if (attempt === FIND_ATTEMPTS || !(await findRefused(ui))) return;
  }
}

async function findRefused(ui: Driver): Promise<boolean> {
  const error = ui.get('multiplayer-error');
  try {
    if (!(await error.isVisible())) return false;
    return ((await error.text()) ?? '').includes('needs a connection');
  } catch {
    return false;
  }
}

export function startMultiplayerSearch(
  timeControl: string
): (ui: Driver) => Promise<void> {
  return async (ui) => {
    await openMultiplayerJourney(ui);
    await retirePreviousMultiplayer(ui);
    await chooseMultiplayerTimeControl(ui, timeControl);
    await tapFindOpponent(ui);
  };
}

export function establishMultiplayerSearch(
  timeControl: string
): (ui: Driver) => Promise<void> {
  return async (ui) => {
    await startMultiplayerSearch(timeControl)(ui);
    await ui
      .get('multiplayer-waiting')
      .expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  };
}

async function playsWhite(ui: Driver): Promise<boolean> {
  await ui
    .get('multiplayer-colour')
    .expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  return ((await ui.get('multiplayer-colour').text()) ?? '').includes('White');
}

type ListedMove = { readonly ply: number; readonly san: string };

const MOVE_ATTEMPTS = 6;
const MOVE_SETTLE_MS = JOURNEY_WAIT_MS / MOVE_ATTEMPTS;

function tapMove(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  expected: ListedMove,
  previous?: ListedMove
): (ui: Driver) => Promise<void> {
  return async (ui) => {
    if (previous !== undefined)
      await ui
        .get(`multiplayer-move-${String(previous.ply)}`)
        .expect.text(previous.san, {
          exact: false,
          timeoutMs: JOURNEY_WAIT_MS,
        });
    const board = ui.get('multiplayer-board');
    const moveList = ui.get(`multiplayer-move-${String(expected.ply)}`);
    const expectedMoves = expected.san;
    for (let attempt = 0; attempt < MOVE_ATTEMPTS; attempt += 1) {
      await board.layout();
      await board.tapAt({ xRatio: from.x / 8, yRatio: from.y / 8 });
      await board.tapAt({ xRatio: to.x / 8, yRatio: to.y / 8 });
      if (
        await settlesWithin(() =>
          moveList.expect.text(expectedMoves, {
            exact: false,
            timeoutMs: MOVE_SETTLE_MS,
          })
        )
      )
        return;
    }
    await moveList.expect.text(expectedMoves, {
      exact: false,
      timeoutMs: MOVE_SETTLE_MS,
    });
  };
}

const E4: ListedMove = { ply: 1, san: 'e4' };

export const PLAY_E4 = tapMove({ x: 4.5, y: 6.5 }, { x: 4.5, y: 4.5 }, E4);
export const PLAY_E5 = tapMove(
  { x: 3.5, y: 6.5 },
  { x: 3.5, y: 4.5 },
  { ply: 2, san: 'e5' },
  E4
);

async function seeE5(ui: Driver): Promise<void> {
  await ui
    .get('multiplayer-move-2')
    .expect.text('e5', { exact: false, timeoutMs: JOURNEY_WAIT_MS });
}

export async function openWithE4AndE5(
  host: Pick<JourneyHost, 'act' | 'actAsGuest'>
): Promise<void> {
  let firstIsWhite = false;
  await host.act('readMultiplayerColour', async (ui) => {
    firstIsWhite = await playsWhite(ui);
  });
  const [white, black] = firstIsWhite
    ? [host.act, host.actAsGuest]
    : [host.actAsGuest, host.act];
  await white('playMultiplayerE4', PLAY_E4);
  await black('playMultiplayerE5', PLAY_E5);
  await white('seeMultiplayerE5', seeE5);
}

export async function resignMultiplayerJourney(ui: Driver): Promise<void> {
  if (await ui.get('multiplayer-open-commands').isVisible())
    await tap(ui, 'multiplayer-open-commands');
  await tap(ui, 'multiplayer-resign');
  await tap(ui, 'multiplayer-confirm');
  await tap(ui, 'multiplayer-dismiss');
}

export async function expectMultiplayerWaiting(ui: Driver): Promise<void> {
  await ui
    .get('multiplayer-waiting')
    .expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
}

export async function expectNoMultiplayerGame(ui: Driver): Promise<void> {
  await ui.get('multiplayer-game').expect.hidden();
}

async function shownGameId(ui: Driver, timeoutMs: number): Promise<string> {
  await ui.get('multiplayer-game').expect.visible({ timeoutMs });
  check(
    !(await ui.get('multiplayer-versus').isVisible()),
    'An introduction covers the ready matched game'
  );
  const html = await ui.snapshotHtml();
  const tag = html?.match(/<[^>]*data-testid="multiplayer-game"[^>]*>/)?.[0];
  check(
    tag?.match(/\sdata-outcome="([^"]+)"/)?.[1] === 'ongoing',
    'there is no ongoing game on the multiplayer board'
  );
  const id = tag?.match(/data-game-id="([^"]+)"/)?.[1];
  check(
    id !== undefined && id.length > 0,
    'the multiplayer board has no game identity'
  );
  return id;
}

export async function expectSharedMultiplayerGame(
  host: Pick<JourneyHost, 'act' | 'actAsGuest' | 'now'>,
  timeoutMs: number
): Promise<void> {
  const deadline = (await host.now()) + timeoutMs;
  let first = '';
  let second = '';
  await host.act('observeMultiplayerGame', async (ui) => {
    first = await shownGameId(ui, timeoutMs);
  });
  const remaining = deadline - (await host.now());
  check(
    remaining >= 0,
    'the multiplayer game did not arrive within the deadline'
  );
  await host.actAsGuest('observeMultiplayerGame', async (ui) => {
    second = await shownGameId(ui, remaining);
  });
  check(
    (await host.now()) <= deadline,
    'the multiplayer game did not arrive within the deadline'
  );
  check(first === second, 'the two people see different multiplayer games');
}

export async function expectMultiplayerWin(ui: Driver): Promise<void> {
  await ui.get('multiplayer-announcement').expect.text('You won', {
    exact: false,
    timeoutMs: JOURNEY_WAIT_MS,
  });
}

export async function expectMultiplayerLoss(ui: Driver): Promise<void> {
  await ui.get('multiplayer-announcement').expect.text('You lost', {
    exact: false,
    timeoutMs: JOURNEY_WAIT_MS,
  });
}

export async function prepareMultiplayerPair(host: JourneyHost): Promise<void> {
  await host.open('signed-in');
  await host.openPeer('signed-in');
  host.defer('multiplayer-host-space', stopMultiplayerSpace);
  host.defer('multiplayer-peer-space', () =>
    host.actAsGuest('stopPeerSpace', stopMultiplayerSpace)
  );
}

export async function prepareMultiplayerGuest(
  host: JourneyHost
): Promise<void> {
  await host.open('anonymous');
  host.defer('multiplayer-host-space', stopMultiplayerSpace);
}

export async function prepareUnfinishedMultiplayerGame(
  host: JourneyHost
): Promise<void> {
  await prepareMultiplayerPair(host);
  await host.act(
    'establishMultiplayerSearch',
    establishMultiplayerSearch('5+0')
  );
  await host.actAsGuest(
    'startMultiplayerSearch',
    startMultiplayerSearch('5+0')
  );
  await expectSharedMultiplayerGame(host, JOURNEY_WAIT_MS);
  await openWithE4AndE5(host);
}
