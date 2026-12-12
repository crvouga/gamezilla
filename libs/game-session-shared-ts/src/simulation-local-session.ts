import type { SimulationSnapshotPayload } from '@libs/game-simulation-shared-ts/simulation-messages';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomLiveCheckpoint } from '@pkgs/room-root-shared-ts/live-checkpoint';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { GameSessionChoice } from './game-session-choice';
import { GameSessionsAttr } from './game-session-state';
import {
  checkpointLocalProgress,
  chooseLocalSimulation,
  dispatchLocalSimulation,
  type LocalSimulationRefusal,
} from './simulation-local-choice';
import {
  LocalSimulationRecovery,
  savedLocalSimulationRecovery,
  streamedLocalSimulationRecovery,
} from './simulation-local-recovery';
import { RecoverSimulation } from './simulation-recovery';
import {
  projectRoomSimulation,
  selectRoomSimulation,
} from './simulation-room-selection';
import { SessionSimulation } from './simulation-session-runtime';
import { CheckpointLocalSimulation } from './simulation-session-state';
import {
  simulationFailed,
  simulationInputProcessingMeasures,
  simulationMeasures,
} from './simulation-telemetry';

export type LocalSimulationRoom = {
  readonly dispatch: (message: Message) => string | null;
  readonly getSnapshot: () => RoomState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly flushIo: () => Promise<void>;
  readonly loadLiveCheckpoint: () => Promise<RoomLiveCheckpoint | null>;
  readonly saveLiveCheckpoint: (message: Message) => Promise<boolean>;
};

export type LocalSimulationOptions = {
  readonly room: LocalSimulationRoom;
  readonly refusal: LocalSimulationRefusal;
  readonly owner: string;
  readonly rules: TurnGames;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly onError: (error: unknown) => void;
  readonly ownsControl?: () => boolean;
  readonly controlToken?: string;
  readonly latestSnapshot?: () => SimulationSnapshotPayload | undefined;
};

const FLUSH_ATTEMPT_LIMIT = 1_000_000;

export class LocalSimulationSession {
  private readonly session: SessionSimulation;
  private readonly unsubscribe: () => void;
  private readonly listeners = new Set<(message: Message) => void>();
  private chain: Promise<void> = Promise.resolve();
  private disposed = false;
  private ready = false;
  private receiving = false;
  private elsewhere = false;

  constructor(private readonly options: LocalSimulationOptions) {
    this.session = this.createSession(options);
    this.session.presenceChanged([{ id: options.owner, clientId: 'local' }]);
    this.unsubscribe = options.room.subscribe(() => {
      if (!this.ownsControl()) this.dispose();
      else if (this.ready)
        this.session.stateChanged(options.room.getSnapshot());
    });
    this.enqueue(() => this.restore()).catch(options.onError);
  }

  private createSession(options: LocalSimulationOptions): SessionSimulation {
    return new SessionSimulation(
      {
        clock: options.clock,
        timers: options.timers,
        broadcast: (message) => {
          if (!this.ownsControl()) return;
          this.receiving = true;
          for (const listener of this.listeners) listener(message);
        },
        commitCommand: (_id, message) =>
          this.enqueue(async () => {
            if (options.room.dispatch(message) === null)
              throw new Error(
                options.refusal(options.room.getSnapshot()) ||
                  'local game state could not be saved; reopen the game to try again'
              );
            await options.room.flushIo();
          }),
        enqueue: (work) => {
          this.enqueue(async () => {
            work();
          }).catch(options.onError);
        },
        onError: (error) => {
          this.receiving = false;
          simulationFailed('local');
          options.onError(error);
        },
      },
      {
        persist: (message) => this.persist(message),
        project: projectRoomSimulation,
        select: (state) =>
          selectRoomSimulation(state, options.rules, options.owner),
        checkpoint: (view, position, change) =>
          CheckpointLocalSimulation({
            gameId: view.id,
            position,
            ...change,
            at: Math.floor(options.clock.now()),
          }),
        measure: simulationMeasures('local'),
        inputProcessed: simulationInputProcessingMeasures('local'),
      }
    );
  }

  private async restore(): Promise<void> {
    const room = this.options.room;
    const saved = await room.loadLiveCheckpoint();
    if (!this.ownsControl()) return;
    const current = GameSessionsAttr.from(room.getSnapshot()).current;
    if (
      this.options.ownsControl === undefined &&
      current?.execution !== undefined &&
      !(
        saved !== null &&
        RecoverSimulation.is(saved.payload) &&
        saved.payload.payload.checkpoint.gameId === current.id
      )
    ) {
      this.elsewhere = true;
      return;
    }
    const command = this.recoverCheckpoint(saved);
    if (command !== null) {
      dispatchLocalSimulation(room, command, this.options.refusal);
      await room.flushIo();
    }
    if (!this.ownsControl()) return;
    this.ready = true;
    this.session.stateChanged(room.getSnapshot());
  }

  private recoverCheckpoint(saved: RoomLiveCheckpoint | null): Message | null {
    const room = this.options.room;
    const streamed = streamedLocalSimulationRecovery(
      room.getSnapshot(),
      this.options.rules,
      this.options.owner,
      this.options.latestSnapshot?.()
    );
    const recovery =
      streamed ??
      (saved === null
        ? null
        : savedLocalSimulationRecovery(
            saved.payload,
            this.options.controlToken
          ));
    return recovery === null
      ? null
      : this.session.recoverCommand(room.getSnapshot(), recovery);
  }

  private persist(message: Message): Promise<boolean> {
    let saved = false;
    return this.enqueue(async () => {
      const token = this.options.controlToken;
      const payload =
        token !== undefined && RecoverSimulation.is(message)
          ? LocalSimulationRecovery({ token, recovery: message })
          : message;
      saved = await this.options.room.saveLiveCheckpoint(payload);
    }).then(() => saved);
  }

  subscribe(listener: (message: Message) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isReady(): boolean {
    return this.receiving && this.ownsControl();
  }

  runsElsewhere(): boolean {
    return this.elsewhere;
  }

  send(message: Message): string | null {
    if (!this.ownsControl()) return null;
    const id = this.options.createId();
    const error = this.session.receiveSignal(
      { id, ts: this.options.clock.now(), payload: message },
      this.options.owner
    );
    if (error !== null) this.options.onError(error);
    return error === null ? id : null;
  }

  choose(choice: GameSessionChoice): Promise<void> {
    if (!this.ownsControl())
      return Promise.reject(
        new Error('the game closed; reopen it to try again')
      );
    return this.enqueue(async () => {
      chooseLocalSimulation({
        room: this.options.room,
        refusal: this.options.refusal,
        choice,
        projected: this.session.projectState(this.options.room.getSnapshot()),
        clock: this.options.clock,
      });
      await this.options.room.flushIo();
    });
  }

  private enqueue(work: () => Promise<void>): Promise<void> {
    const run = this.chain.then(() =>
      this.ownsControl() ? work() : undefined
    );
    this.chain = run.then(
      () => {},
      () => {}
    );
    return run;
  }

  async flush(): Promise<void> {
    for (let attempt = 0; attempt < FLUSH_ATTEMPT_LIMIT; attempt++) {
      const chain = this.chain;
      await chain;
      await this.options.room.flushIo();
      if (chain === this.chain) return;
    }
    throw new Error(
      `local game work did not settle within ${String(FLUSH_ATTEMPT_LIMIT)} flushes`
    );
  }

  private ownsControl(): boolean {
    return !this.disposed && (this.options.ownsControl?.() ?? true);
  }

  dispose(): void {
    if (this.disposed) return;
    const checkpoint = this.ownsControl();
    this.disposed = true;
    this.unsubscribe();
    try {
      if (checkpoint)
        checkpointLocalProgress({
          room: this.options.room,
          refusal: this.options.refusal,
          projected: this.session.projectState(this.options.room.getSnapshot()),
          clock: this.options.clock,
        });
    } catch (error) {
      this.options.onError(error);
    }
    this.session.dispose();
    this.listeners.clear();
  }
}
