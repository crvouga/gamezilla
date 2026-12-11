import { LOCK_ON_MS } from '@libs/battleship-client-ts/battleship-board';
import { battleshipAutomation } from '@libs/battleship-shared-ts/battleship-automation';
import {
  SHIP_IDS,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import {
  chooseSetupShip,
  placeShipOnSetupBoard,
  setupBoardIsEditable,
} from '@libs/battleship-shared-ts/battleship-setup-gestures';
import { operateGameSessionControls } from '@libs/game-session-harness-ts/game-session-controls';
import type { GameSessionSeat } from '@libs/game-session-harness-ts/game-session-lineup';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import {
  GAME_SESSION_BOARD,
  playOnGameSessionBoard,
} from '@libs/game-session-harness-ts/game-session-moves';
import { openGameSessionPlace } from '@libs/game-session-harness-ts/game-session-places';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { chooseGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import { actorPage } from '@libs/harness-ts/actor-page';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { BATTLESHIP_SETUP_BOARD } from './battleship-view';

type DriverNode = ReturnType<Awaited<ReturnType<typeof actorUi>>['get']>;

export type BattleshipLineup = {
  readonly host?: string;
  readonly first?: GameSessionSeat;
  readonly second?: GameSessionSeat;
  readonly watchers?: readonly string[];
  readonly ready?: boolean;
  readonly active?: boolean;
  readonly fleets?: { readonly first?: string; readonly second?: string };
  readonly shots?: readonly string[];
};

export const establishBattleship = scenarioAction({
  name: 'establishBattleship',
  act: async (s, lineup: BattleshipLineup = {}) => {
    await Promise.resolve(
      establishGameSession.act(s, 'battleship', {
        ...(lineup.host === undefined ? {} : { host: lineup.host }),
        ...(lineup.first === undefined ? {} : { first: lineup.first }),
        ...(lineup.second === undefined ? {} : { second: lineup.second }),
        ...(lineup.watchers === undefined ? {} : { watchers: lineup.watchers }),
        ...(lineup.ready === undefined ? {} : { ready: lineup.ready }),
        ...(lineup.active === undefined ? {} : { active: lineup.active }),
        setups: {
          ...(lineup.fleets?.first === undefined
            ? {}
            : { white: lineup.fleets.first }),
          ...(lineup.fleets?.second === undefined
            ? {}
            : { black: lineup.fleets.second }),
        },
        moves: lineup.shots ?? [],
      })
    );
  },
});

async function press(
  node: DriverNode,
  keyboard: boolean | undefined,
  key: 'enter' | 'space' = 'enter'
) {
  if (keyboard) await node.key(key);
  else await node.tap();
}

const FLEET_ROW = 'game-session-setup-open';

export async function openFleetSetup(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const ui = await actorUi(s, actor);
  if (!(await ui.get(FLEET_ROW).isVisible())) return;
  await openGameSessionPlace(s, actor, FLEET_ROW, BATTLESHIP_SETUP_BOARD);
}

export const showFleetSetup = scenarioAction({
  name: 'showFleetSetup',
  act: openFleetSetup,
});

async function setupBoard(s: ProductHarness, actor: string) {
  await openFleetSetup(s, actor);
  const ui = await actorUi(s, actor);
  return (await setupBoardIsEditable(ui, BATTLESHIP_SETUP_BOARD)) ? ui : null;
}

async function chooseShip(
  s: ProductHarness,
  actor: string,
  ship: ShipId,
  keyboard: boolean | undefined
): Promise<void> {
  const ui = await actorUi(s, actor);
  await chooseSetupShip(ui, BATTLESHIP_SETUP_BOARD, ship, keyboard);
  await s.session.waitForIdle();
}

async function rotateChosen(
  s: ProductHarness,
  actor: string,
  keyboard: boolean | undefined
): Promise<void> {
  const ui = await actorUi(s, actor);
  await press(ui.get(`${BATTLESHIP_SETUP_BOARD}-rotate`), keyboard);
  await s.session.waitForIdle();
}

export type ShipPlacement = Parameters<typeof placeShipOnSetupBoard>[2];

export const placeBattleshipShip = scenarioAction<
  [actor: string, placement: ShipPlacement, keyboard?: boolean]
>({
  name: 'placeBattleshipShip',
  act: async (
    s,
    actor: string,
    placement: ShipPlacement,
    keyboard?: boolean
  ) => {
    await openFleetSetup(s, actor);
    const ui = await actorUi(s, actor);
    await placeShipOnSetupBoard(
      ui,
      BATTLESHIP_SETUP_BOARD,
      placement,
      keyboard
    );
    await s.session.waitForIdle();
  },
});

export const rotateBattleshipShip = scenarioAction<
  [actor: string, ship: ShipId, keyboard?: boolean]
>({
  name: 'rotateBattleshipShip',
  act: async (s, actor: string, ship: ShipId, keyboard?: boolean) => {
    if ((await setupBoard(s, actor)) === null) return;
    await chooseShip(s, actor, ship, keyboard);
    await rotateChosen(s, actor, keyboard);
  },
});

export const arrangeBattleshipFleet = scenarioAction({
  name: 'arrangeBattleshipFleet',
  act: async (s, actor: string, fleet: string) => {
    const ui = await setupBoard(s, actor);
    if (ui === null) return;
    for (const ship of SHIP_IDS) {
      await chooseShip(s, actor, ship, false);
      const remove = ui.get(`${BATTLESHIP_SETUP_BOARD}-remove`);
      if (await pressable(remove)) await remove.tap();
      await s.session.waitForIdle();
    }
    await battleshipAutomation.arrange?.(ui, BATTLESHIP_SETUP_BOARD, fleet);
    await s.session.waitForIdle();
  },
});

export const askForRandomFleet = scenarioAction({
  name: 'askForRandomFleet',
  act: async (s, actor: string) => {
    await openFleetSetup(s, actor);
    const ui = await actorUi(s, actor);
    await tapRandomFleetIfPressable(ui.get('game-session-setup-random'), () =>
      s.session.waitForIdle()
    );
  },
});

type PressableNode = Pick<DriverNode, 'isVisible' | 'attribute' | 'tap'>;

export async function tapRandomFleetIfPressable(
  random: PressableNode,
  waitForIdle: () => Promise<void>
): Promise<void> {
  if (!(await pressable(random))) return;
  await random.tap();
  await waitForIdle();
}

async function pressable(node: PressableNode): Promise<boolean> {
  return (
    (await node.isVisible()) &&
    (await node.attribute('disabled')) === null &&
    (await node.attribute('aria-disabled')) !== 'true'
  );
}

export const becomeBattleshipReady = scenarioAction({
  name: 'becomeBattleshipReady',
  act: async (s, actor: string) => {
    const screen = await readGameSessionScreen(s, actor);
    const side = screen?.mySide ?? null;
    if (side === null || screen?.current?.ready.includes(side) !== false)
      return;
    const ready = (await actorUi(s, actor)).get('game-session-ready');
    if (!(await pressable(ready))) return;
    await playOnGameSessionBoard(s, actor, async () => {
      await ready.tap();
      return 'made';
    });
  },
});

export const startBattleship = scenarioAction({
  name: 'startBattleship',
  act: (s, actor: string) =>
    operateGameSessionControls(s, actor, { operation: 'start' }),
});

export const shootBattleship = scenarioAction<
  [actor: string, cell: string, keyboard?: boolean]
>({
  name: 'shootBattleship',
  act: async (s, actor: string, cell: string, keyboard?: boolean) => {
    const screen = await readGameSessionScreen(s, actor);
    if (screen?.current == null) throw new Error(`${actor} sees no game`);
    const ui = await actorUi(s, actor);
    const target = ui.get(`${GAME_SESSION_BOARD}-target-${cell}`);
    const hasRegion = await ui.get(`${GAME_SESSION_BOARD}-region`).isVisible();
    const queueing =
      (await ui.get(`${GAME_SESSION_BOARD}-queue-hint`).isVisible()) ||
      (await ui.get(`${GAME_SESSION_BOARD}-queued`).isVisible());
    const canAim =
      !queueing &&
      (await ui.get(`${GAME_SESSION_BOARD}-confirmation`).isVisible()) &&
      (await target.attribute('aria-disabled')) === 'false';
    if (canAim) {
      await playOnGameSessionBoard(s, actor, async () => {
        const boardUi = await actorUi(s, actor);
        if (hasRegion) {
          const area =
            Number(cell.charAt(0) >= 'f') +
            Math.floor((Number(cell.slice(1)) - 1) / 2) * 2;
          await press(
            boardUi.get(`${GAME_SESSION_BOARD}-area-${area}`),
            keyboard
          );
          await press(
            boardUi.get(`${GAME_SESSION_BOARD}-aim-${cell}`),
            keyboard
          );
        } else {
          await press(
            boardUi.get(`${GAME_SESSION_BOARD}-target-${cell}`),
            keyboard
          );
        }
        const lock = boardUi.get(`${GAME_SESSION_BOARD}-lock-on`);
        await lock.wait('visible');
        await s.session.advanceTime(LOCK_ON_MS);
        await lock.wait('hidden');
        return 'made';
      });
      return;
    }
    await chooseGameSession(s, actor, {
      operation: 'move',
      uci: cell,
      ply: screen.current.moves.length,
    });
  },
});

export const chooseBattleshipTarget = scenarioAction({
  name: 'chooseBattleshipTarget',
  act: async (s, actor: string, cell: string) => {
    const ui = await actorUi(s, actor);
    if (await ui.get(`${GAME_SESSION_BOARD}-region`).isVisible()) {
      const area =
        Number(cell.charAt(0) >= 'f') +
        Math.floor((Number(cell.slice(1)) - 1) / 2) * 2;
      await ui.get(`${GAME_SESSION_BOARD}-area-${area}`).key('enter');
      await ui.get(`${GAME_SESSION_BOARD}-aim-${cell}`).key('enter');
    } else {
      await ui.get(`${GAME_SESSION_BOARD}-target-${cell}`).key('enter');
    }
    await s.session.waitForIdle();
  },
});

export const preferBattleshipReducedMotion = scenarioAction({
  name: 'preferBattleshipReducedMotion',
  act: async (s, actor: string) => {
    await present(
      s.actors.get(actor),
      's.actors.get(actor)'
    ).device.setReducedMotion(true);
  },
});

export const listenToBattleship = scenarioAction({
  name: 'listenToBattleship',
  act: async (s, actor: string) => {
    await actorPage(s, actor);
  },
});

export const BATTLESHIP_ACTIONS = [
  establishBattleship,
  placeBattleshipShip,
  rotateBattleshipShip,
  arrangeBattleshipFleet,
  askForRandomFleet,
  becomeBattleshipReady,
  startBattleship,
  shootBattleship,
  chooseBattleshipTarget,
  preferBattleshipReducedMotion,
  listenToBattleship,
];
