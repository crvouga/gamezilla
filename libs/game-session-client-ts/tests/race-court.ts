import {
  connectSimulationPresentation,
  type SimulationPresentation,
} from '@libs/game-session-client-ts/simulation-presentation-session';
import {
  RequestSimulationSnapshot,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { raceGame } from './reference-race-game';
import { virtualFrames } from './virtual-frames';

type Options = Parameters<typeof connectSimulationPresentation>[0];
type Receive = Parameters<Options['subscribeSignal']>[0];
type HarnessTime = ReturnType<typeof createHarnessClock>;

export type RaceCourtOptions = {
  readonly generation: () => string;
  readonly isReady: () => boolean;
  readonly requests?: string[];
  readonly inputs?: number[];
  readonly sent?: unknown[];
  readonly changed?: (view: SimulationPresentation) => void;
  readonly simulation?: Options['simulation'];
};

export function connectRaceCourt(time: HarnessTime, options: RaceCourtOptions) {
  const listeners: { receive: Receive; roomChanged: () => void } = {
    receive: () => {},
    roomChanged: () => {},
  };
  const connection = connectSimulationPresentation({
    simulation:
      options.simulation ??
      present(
        raceGame.registration.simulation,
        'raceGame.registration.simulation'
      ),
    ...time,
    frames: virtualFrames(time),
    generation: options.generation,
    isReady: options.isReady,
    send: (message) => {
      options.sent?.push(message);
      if (RequestSimulationSnapshot.is(message))
        options.requests?.push(options.generation());
      if (SubmitSimulationInput.is(message))
        options.inputs?.push(message.payload.tick);
      return 'race-signal';
    },
    subscribeSignal: (listener) => {
      listeners.receive = listener;
      return () => {};
    },
    subscribeRoom: (listener) => {
      listeners.roomChanged = listener;
      return () => {};
    },
    measure: () => {},
    changed: options.changed ?? (() => {}),
  });
  return { connection, listeners };
}
