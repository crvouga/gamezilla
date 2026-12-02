import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import {
  gameSessionStartable,
  type PlayMode,
} from '@libs/game-session-shared-ts/game-session-state';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { controlIsEnabled } from '@pkgs/ui-testing-root-shared-ts/control-is-enabled';
import { showGameSessions } from './game-navigation';
import {
  openGameSessionPlace,
  showGameSessionHome,
} from './game-session-places';
import type { GameSessionProbe } from './game-session-probe';
import { readGameSessionProbe } from './game-session-probe';
import {
  chooseGameSession,
  waitGameSessionSettled,
  withKnownSetup,
} from './game-session-ui';
import { isTurnHarnessGame } from './harness-game';
import { harnessGameAt } from './harness-game-of';
import { keepsOwnPrivateSetup } from './own-private-setups';
import { dealKnownHandsOnStart } from './room-draws';

function gameSessionControl(input: GameSessionInput): string {
  if ('side' in input) return `game-session-${input.side}-${input.operation}`;
  switch (input.operation) {
    case 'create':
      return 'game-session-create';
    case 'rematch':
      return 'game-session-rematch';
    case 'unready':
      return 'game-session-ready';
    case 'move':
      return 'game-session-board';
    case 'claimWin':
      return 'game-session-claim-win';
    default:
      return `game-session-${input.operation}`;
  }
}

const SEAT_PLACE_OPERATIONS: readonly string[] = [
  'take',
  'bot',
  'local',
  'open',
  'close',
  'release',
  'claim',
  'revoke',
];

const CLOCK_PLACE_OPERATIONS: readonly string[] = ['swap', 'clock', 'untimed'];

const GAME_MENU_OPERATIONS: readonly string[] = ['offer', 'resign', 'cancel'];

function placeRow(input: GameSessionInput, probe: GameSessionProbe): string {
  if ('side' in input && SEAT_PLACE_OPERATIONS.includes(input.operation))
    return `game-session-${input.side}-choices`;
  if (CLOCK_PLACE_OPERATIONS.includes(input.operation))
    return 'game-session-options';
  if (
    GAME_MENU_OPERATIONS.includes(input.operation) &&
    probe.current?.status === 'active'
  )
    return 'game-session-commands';
  if (input.operation === 'ready' && probe.privateSetup !== null)
    return 'game-session-setup-open';
  return '';
}

async function revealControl(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput,
  probe: GameSessionProbe
): Promise<void> {
  const ui = await actorUi(s, actor);
  const row = placeRow(input, probe);
  const target = gameSessionControl(input);
  if (
    input.operation === 'create' &&
    (await ui.get('game-session-new').isVisible())
  ) {
    await ui.get('game-session-new').tap();
  } else if (row === '') await showGameSessionHome(s, actor);
  else await openGameSessionPlace(s, actor, row, target);
  if (
    input.operation === 'clock' &&
    (await ui.get('game-session-minutes').isVisible())
  ) {
    await ui.get('game-session-minutes').clear();
    await ui.get('game-session-minutes').input(String(input.minutes));
    await ui.get('game-session-increment').clear();
    await ui.get('game-session-increment').input(String(input.increment));
  }
}

function confirmUnavailable(
  probe: GameSessionProbe,
  input: GameSessionInput
): boolean {
  if (input.operation !== 'cancel' && input.operation !== 'resign')
    return false;
  if (!probe.connected || probe.current === null) return true;
  if (input.operation === 'resign')
    return (
      probe.current.status !== 'active' ||
      probe.mySide === null ||
      !probe.gates['play']
    );
  return (
    !['configuring', 'active'].includes(probe.current.status) ||
    !probe.gates['cancel']
  );
}

function ownSeatReady(probe: GameSessionProbe): boolean {
  return (
    probe.mySide !== null &&
    probe.current?.ready.includes(probe.mySide) === true
  );
}

function roomStateNeedsDevice(
  probe: GameSessionProbe,
  input: GameSessionInput
): boolean {
  return (
    (probe.current === null && input.operation !== 'create') ||
    (input.operation === 'start' &&
      (probe.current === null || !gameSessionStartable(probe.current)))
  );
}

function operationNeedsDevice(
  input: GameSessionInput,
  ready: boolean
): boolean {
  return (
    input.operation === 'invite' ||
    input.operation === 'move' ||
    (input.operation === 'ready' && ready) ||
    (input.operation === 'unready' && !ready)
  );
}

function needsModifiedDevice(
  probe: GameSessionProbe,
  input: GameSessionInput
): boolean {
  return (
    roomStateNeedsDevice(probe, input) ||
    operationNeedsDevice(input, ownSeatReady(probe)) ||
    confirmUnavailable(probe, input)
  );
}

async function controlUsable(
  s: ProductHarness,
  actor: string,
  target: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  if (!(await ui.get(target).isVisible())) return false;
  if (
    !controlIsEnabled(
      await ui.get(target).attribute('disabled'),
      await ui.get(target).attribute('aria-disabled')
    )
  )
    return false;
  const button = (await ui.snapshotHtml())?.match(
    new RegExp(`<button[^>]*data-testid="${target}"[^>]*>`)
  )?.[0];
  return button?.includes('data-phase="success"') !== true;
}

async function arrangeSetup(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput,
  probe: GameSessionProbe
): Promise<void> {
  if (
    input.operation !== 'ready' ||
    probe.current === null ||
    keepsOwnPrivateSetup(s, actor)
  )
    return;
  const ready = await withKnownSetup(s, actor, input);
  const setup = ready.operation === 'ready' ? ready.setup : undefined;
  const game = harnessGameAt(s, probe.current.fen);
  const arrange = isTurnHarnessGame(game)
    ? game.shared.automation.turns.arrange
    : undefined;
  if (setup === undefined || arrange === undefined) return;
  await arrange(await actorUi(s, actor), 'game-session-setup', setup);
}

function isCancelOrResign(input: GameSessionInput): boolean {
  return input.operation === 'cancel' || input.operation === 'resign';
}

async function tapAndSettle(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput,
  probe: GameSessionProbe
): Promise<void> {
  const target = gameSessionControl(input);
  const ui = await actorUi(s, actor);
  await ui.get(target).tap();
  if (isCancelOrResign(input)) await ui.get(`${target}-confirm`).tap();
  const refusal = await waitGameSessionSettled(s, actor, probe.settled);
  if (input.operation === 'offer' && refusal === '') {
    await ui.get('game-session-resume').expect.hidden();
    return;
  }
  if (isCancelOrResign(input) && (await ui.get(`${target}-done`).isVisible()))
    await ui.get(`${target}-done`).tap();
  await showGameSessionHome(s, actor);
}

export async function operateGameSessionControls(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput
): Promise<void> {
  const probe = await readGameSessionProbe(s, actor);
  if (probe === null) throw new Error(`${actor} sees no game session screen`);
  const target = gameSessionControl(input);
  if (needsModifiedDevice(probe, input)) {
    await chooseGameSession(s, actor, input);
    return;
  }
  await revealControl(s, actor, input, probe);
  if (!(await controlUsable(s, actor, target))) {
    await showGameSessionHome(s, actor);
    await chooseGameSession(s, actor, input);
    return;
  }
  await arrangeSetup(s, actor, input, probe);
  await dealKnownHandsOnStart(s, actor, input.operation);
  await tapAndSettle(s, actor, input, probe);
}

export const operateGameSession = scenarioAction({
  name: 'operateGameSession',
  act: operateGameSessionControls,
});

export const createGameSessionIn = scenarioAction({
  name: 'createGameSessionIn',
  act: async (
    s,
    gameId: string,
    who: {
      readonly host: string;
      readonly actor: string;
      readonly mode?: PlayMode;
    }
  ) => {
    const { host, actor, mode = 'vs-human' } = who;
    await showGameSessions(s, host, gameId, mode);
    if (actor !== host) await showGameSessions(s, actor, gameId, mode);
    await operateGameSessionControls(s, actor, { operation: 'create', mode });
  },
});
