import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { matchRoomGame } from '@libs/game-matchmaking-shared-ts/match-room';
import {
  multiplayerOwner,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { createSettledConnectionLoss } from '@libs/game-session-client-ts/settled-connection-loss';
import {
  connectSimulationPresentation,
  type SimulationPresentation,
  samePresentation,
} from '@libs/game-session-client-ts/simulation-presentation-session';
import {
  simulationFrameMeasures,
  simulationReplicaMeasures,
} from '@libs/game-session-shared-ts/simulation-telemetry';
import type { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import {
  useClock,
  useOptionalFramePort,
  useOptionalVisibilityPort,
} from '@pkgs/clock-client-ts/solid';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import { matchingMultiplayerRoomGame } from './multiplayer-room-game';
import type { MatchRoomClient } from './use-match-room';

function executionGeneration(
  execution: SimulationExecution | undefined
): string | undefined {
  return execution === undefined
    ? undefined
    : `${execution.epoch}:${execution.inputGeneration}`;
}

function idlePresentation(): SimulationPresentation {
  return { position: null, paused: true, stale: true };
}

type PresentationLink = {
  replica: SimulationReplica | null;
  refresh: (() => void) | null;
  connected: boolean;
};

type PresentationWiring = {
  readonly live: MatchRoomClient;
  readonly current: Accessor<MultiplayerGame>;
  readonly rules: ReturnType<typeof useTurnGames>;
  readonly clock: ReturnType<typeof useClock>;
  readonly framePort: ReturnType<typeof useOptionalFramePort>;
  readonly visibilityPort: ReturnType<typeof useOptionalVisibilityPort>;
  readonly online: Accessor<boolean>;
  readonly link: PresentationLink;
  readonly setShown: (value: SimulationPresentation) => void;
};

function watchMatchRoom(room: MatchRoomClient, listener: () => void) {
  const stopState = room.state.watch(listener);
  const stopSync = room.status.watch((status) => status.isSynced, listener);
  return () => {
    stopState();
    stopSync();
  };
}

function connectPresentation(wiring: PresentationWiring): () => void {
  const {
    live,
    current,
    rules,
    clock,
    framePort,
    visibilityPort,
    online,
    link,
    setShown,
  } = wiring;
  const definition = rules.simulation(
    rules.forPosition(untrack(current).fen).id
  );
  if (definition === undefined) {
    throw new Error('the matched game has no simulation for its position');
  }
  const acceptedRoom = () =>
    matchingMultiplayerRoomGame(
      untrack(current),
      matchRoomGame(live.state.read())
    );
  const connection = connectSimulationPresentation({
    simulation: definition,
    clock,
    ...(framePort === undefined
      ? {}
      : {
          frames: {
            requestAnimationFrame: framePort.request,
            cancelAnimationFrame: framePort.cancel,
          },
        }),
    ...(visibilityPort === undefined ? {} : { visibility: visibilityPort }),
    generation: () => executionGeneration(acceptedRoom()?.execution),
    isReady: () =>
      untrack(online) && acceptedRoom() !== null && live.status.read().isSynced,
    send: live.live.send,
    subscribeSignal: live.live.watch,
    subscribeRoom: (listener) => watchMatchRoom(live, listener),
    changed: setShown,
    measure: simulationReplicaMeasures('matched'),
    framed: simulationFrameMeasures('matched'),
  });
  link.replica = connection.replica;
  link.refresh = connection.refresh;
  if (link.connected) connection.refresh();
  return () => {
    connection.dispose();
    if (link.replica === connection.replica) link.replica = null;
    if (link.refresh === connection.refresh) link.refresh = null;
  };
}

function ownedMatchedSides(
  game: MultiplayerGame,
  myId: string,
  active: boolean
): GameSimulationControls['sides'] {
  if (!active) return [];
  return multiplayerSides(game).filter(
    (side) => multiplayerOwner(game, side) === myId
  );
}

export function useMatchedSimulation(
  current: Accessor<MultiplayerGame>,
  room: Accessor<MatchRoomClient | null>,
  myId: Accessor<string>,
  online: Accessor<boolean>
) {
  const rules = useTurnGames();
  const clock = useClock();
  const framePort = useOptionalFramePort();
  const visibilityPort = useOptionalVisibilityPort();
  const [shown, setShown] = createSignal<SimulationPresentation>(
    idlePresentation(),
    { equals: samePresentation }
  );
  const link: PresentationLink = {
    replica: null,
    refresh: null,
    connected: false,
  };
  const key = createMemo(() =>
    current().outcome === 'ongoing' &&
    rules.simulation(rules.forPosition(current().fen).id) !== undefined
      ? current().id
      : ''
  );
  createEffect(online, (now) => {
    link.connected = now;
    if (now) link.refresh?.();
  });
  createEffect(
    () => [room(), key()] as const,
    ([live, id]) => {
      setShown(idlePresentation());
      if (live === null || id === '') return;
      return connectPresentation({
        live,
        current,
        rules,
        clock,
        framePort,
        visibilityPort,
        online,
        link,
        setShown,
      });
    }
  );
  const sides = useMatchedSides(current, myId, () => online() && key() !== '');
  const stale = createSettledConnectionLoss(() => shown().stale || !online());
  const controls = createMemo<GameSimulationControls>(() =>
    matchedControls(sides(), shown(), stale(), () => link.replica)
  );
  return {
    active: () => key() !== '',
    position: () => shown().position,
    controls,
  };
}

function matchedControls(
  sides: GameSimulationControls['sides'],
  shown: SimulationPresentation,
  stale: boolean,
  replica: () => SimulationReplica | null
): GameSimulationControls {
  return {
    sides,
    paused: shown.paused,
    stale,
    onInput: (side, input) => {
      if (sides.includes(side)) replica()?.control(side, input);
    },
    onRelease: () => replica()?.release(),
  };
}

function useMatchedSides(
  current: Accessor<MultiplayerGame>,
  myId: Accessor<string>,
  active: Accessor<boolean>
) {
  const session = useSpaceSessionStatus();
  return createMemo(() =>
    ownedMatchedSides(current(), myId(), active() && !session?.readOnly)
  );
}
