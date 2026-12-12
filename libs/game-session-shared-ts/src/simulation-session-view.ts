import type { Message } from '@pkgs/message-shared-ts/message';
import type { LiveRoomPorts } from '@pkgs/room-root-shared-ts/runtime';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type {
  BotDifficulty,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';

export type SimulationSessionView = {
  readonly id: string;
  readonly active: boolean;
  readonly available: boolean;
  readonly position: string;
  readonly simulation: RegisteredSimulation;
  readonly controllers: ReadonlyMap<GameSide, string>;
  readonly bots: readonly {
    readonly side: GameSide;
    readonly difficulty: BotDifficulty;
  }[];
  readonly execution: SimulationExecution | undefined;
};
export type SelectedSimulation = {
  readonly state: RoomState;
  readonly view: SimulationSessionView | null;
};

export type SimulationSessionBinding = {
  readonly serialPersistence?: boolean;
  readonly persist: LiveRoomPorts<Message>['saveLiveState'];
  readonly project?: (
    state: RoomState,
    position: string,
    execution: SimulationExecution
  ) => RoomState;
  readonly select: (state: RoomState) => SimulationSessionView | null;
  readonly checkpoint: (
    view: SimulationSessionView,
    position: string,
    change: {
      readonly execution: SimulationExecution;
      readonly previousEpoch: string | null;
    }
  ) => Message;
  readonly measure: (sample: {
    durationMs: number;
    delayMs: number;
    droppedTicks: number;
  }) => void;
  readonly inputProcessed: (milliseconds: readonly number[]) => void;
};
