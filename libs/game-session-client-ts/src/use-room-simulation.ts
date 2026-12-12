import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import { gameSessionCreatorCan } from '@libs/game-session-shared-ts/game-session-creator-permission';
import { soloGameSession } from '@libs/game-session-shared-ts/game-session-local';
import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  type SpaceOpenRoomEntry,
  useSpaceOpenRoomEntry,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  useClock,
  useOptionalFramePort,
  useOptionalVisibilityPort,
  useTimers,
} from '@pkgs/clock-client-ts/solid';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import { connectRoomSimulation } from './room-simulation-session';
import { createSettledConnectionLoss } from './settled-connection-loss';

function createSimulationSignals() {
  const [position, setPosition] = createSignal<string | null>(null);
  const [paused, setPaused] = createSignal(true);
  const [stale, setStale] = createSignal(true);
  const [error, setError] = createSignal(false);
  const [steering, setSteering] = createSignal<Steering>({});
  const [elsewhere, setElsewhere] = createSignal(false);
  const [attempt, setAttempt] = createSignal(0);
  return {
    position,
    setPosition,
    paused,
    setPaused,
    stale,
    setStale,
    error,
    setError,
    steering,
    setSteering,
    elsewhere,
    setElsewhere,
    attempt,
    setAttempt,
  };
}

type SimulationSignals = ReturnType<typeof createSimulationSignals>;

function useSimulationLink(
  current: Accessor<GameSession | null>,
  myId: Accessor<string>,
  signals: SimulationSignals
) {
  const rules = useTurnGames();
  const clock = useClock();
  const timers = useTimers();
  const framePort = useOptionalFramePort();
  const visibilityPort = useOptionalVisibilityPort();
  const createId = useCreateId();
  const logger = useLogger('local-simulation');
  let connection: ReturnType<typeof connectRoomSimulation> | null = null;
  const connect = (entry: SpaceOpenRoomEntry): (() => void) => {
    const next = connectRoomSimulation({
      room: entry.room,
      clientId: entry.clientId,
      game: present(untrack(current), 'untrack(current)'),
      owner: untrack(myId),
      rules,
      clock,
      timers,
      ...(framePort === undefined
        ? {}
        : {
            frames: {
              requestAnimationFrame: framePort.request,
              cancelAnimationFrame: framePort.cancel,
            },
          }),
      ...(visibilityPort === undefined ? {} : { visibility: visibilityPort }),
      createId,
      changed: (next) => {
        signals.setPosition(next.position);
        signals.setPaused(next.paused);
        signals.setStale(next.stale);
        signals.setElsewhere(connection?.runsElsewhere() ?? false);
      },
      steered: signals.setSteering,
      failed: (error) => {
        signals.setError(true);
        reportStopped(logger, error);
      },
    });
    connection = next;
    return () => {
      next.dispose();
      if (connection === next) connection = null;
    };
  };
  return {
    connect,
    connection: () => connection,
    chooseLocal: (choice: GameSessionChoice) =>
      connection?.chooseLocal(choice) ?? null,
  };
}

export function useRoomSimulation(
  current: Accessor<GameSession | null>,
  myId: Accessor<string>,
  allowed: Accessor<boolean>
) {
  const spaceId = useSpaceRoomSessionId();
  const entry = useSpaceOpenRoomEntry(() => spaceId() ?? '');
  const signals = createSimulationSignals();
  const link = useSimulationLink(current, myId, signals);
  const key = useSimulationKey(current, myId);
  createEffect(
    () => ({ attempt: signals.attempt(), entry: entry(), id: key() }),
    (now) => {
      signals.setPosition(null);
      signals.setError(false);
      signals.setSteering({});
      signals.setElsewhere(false);
      if (now.entry == null || now.id === '') return;
      return link.connect(now.entry);
    }
  );
  const sides = useSteeredSides(current, myId, allowed, {
    steering: signals.steering,
    elsewhere: signals.elsewhere,
    clientId: () => entry()?.clientId,
  });
  const controls = useSimulationControls(link.connection, sides, {
    paused: signals.paused,
    stale: createSettledConnectionLoss(signals.stale),
    elsewhere: signals.elsewhere,
  });
  return {
    position: signals.position,
    controls,
    error: signals.error,
    restart: () => signals.setAttempt((n) => n + 1),
    active: () => key() !== '',
    chooseLocal: link.chooseLocal,
  };
}

type Steering = Readonly<Record<string, string>>;

function useSimulationControls(
  connection: () => ReturnType<typeof connectRoomSimulation> | null,
  sides: ReturnType<typeof useSteeredSides>,
  state: {
    readonly paused: Accessor<boolean>;
    readonly stale: Accessor<boolean>;
    readonly elsewhere: Accessor<boolean>;
  }
): Accessor<GameSimulationControls> {
  return createMemo<GameSimulationControls>(() => {
    const here = sides.here();
    return {
      paused: state.paused(),
      stale: state.stale(),
      sides: here,
      elsewhere: sides.elsewhere(),
      onInput: (side, input) => {
        if (here.includes(side)) connection()?.replica.control(side, input);
      },
      onRelease: () => connection()?.replica.release(),
    };
  });
}

function useSimulationKey(
  current: Accessor<GameSession | null>,
  myId: Accessor<string>
): Accessor<string> {
  const rules = useTurnGames();
  return createMemo(() => {
    const game = current();
    return game?.status === 'active' &&
      rules.simulation(rules.forPosition(game.fen).id) !== undefined
      ? `${game.id}:${soloGameSession(game, rules) ? myId() : 'shared'}`
      : '';
  });
}

function reportStopped(
  logger: ReturnType<typeof useLogger>,
  error: unknown
): void {
  try {
    logger.error('The local simulation stopped', { error });
  } catch (sinkFailure) {
    console.error(
      'The local simulation stopped and the logger failed',
      error,
      sinkFailure
    );
  }
}

function useSteeredSides(
  current: Accessor<GameSession | null>,
  myId: Accessor<string>,
  allowed: Accessor<boolean>,
  device: {
    readonly steering: Accessor<Steering>;
    readonly elsewhere: Accessor<boolean>;
    readonly clientId: Accessor<string | undefined>;
  }
) {
  const mine = createMemo(() => {
    const game = current();
    return game === null || !allowed()
      ? []
      : game.sides.filter((side) =>
          game[side].kind === 'person'
            ? game[side].person === myId()
            : game[side].kind === 'local' &&
              gameSessionCreatorCan(
                game,
                myId(),
                PERMISSION.gameSessionRunLocal
              )
        );
  });
  const here = createMemo(() =>
    device.elsewhere()
      ? []
      : mine().filter((side) => {
          const steering = device.steering()[side];
          return steering === undefined || steering === device.clientId();
        })
  );
  return {
    here,
    elsewhere: () => mine().filter((side) => !here().includes(side)),
  };
}
