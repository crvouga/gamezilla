import {
  driveSimulation,
  type SimulationDriverPorts,
} from '@libs/game-simulation-shared-ts/simulation-driver';
import type { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  RequestSimulationSnapshot,
  type SimulationInputPayload,
  SimulationInputRelayed,
  type SimulationSnapshotPayload,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomCommand, RoomError } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import type {
  SimulationInputPolicy,
  SimulationRounds,
} from '@pkgs/turn-game-shared-ts/game-simulation';
import type {
  SimulationCodec,
  SimulationInput,
  SimulationSnapshot,
} from '@pkgs/turn-game-shared-ts/simulation';
import { SimulationInputProcessing } from './simulation-input-processing';

export type SimulationAuthorityRules<S, I> = {
  readonly epoch: string;
  readonly controllers: ReadonlyMap<string, string>;
  readonly codec: SimulationCodec<S>;
  readonly parseInput: (value: unknown) => I | null;
  readonly input?: SimulationInputPolicy;
  readonly rounds?: SimulationRounds<S, I>;
};

export type SimulationAuthorityPorts<S> = Omit<
  SimulationDriverPorts<S>,
  'publish'
> & {
  readonly publish: (
    message: Message<SimulationSnapshotPayload>,
    audience?: readonly string[]
  ) => void;
  readonly relay?: (message: Message) => void;
  readonly inputProcessed: (milliseconds: readonly number[]) => void;
  readonly inputRefused?: (reason: SimulationInputRefusal) => void;
};

const HELD_CONTROL_LATE_MS = 250;
const COMMAND_LEAD_MS = 500;

export type SimulationInputRefusal =
  | 'epoch'
  | 'owner'
  | 'paused'
  | 'invalid'
  | 'round'
  | 'late'
  | 'future'
  | 'full';

export class SimulationAuthority<S, I> {
  private readonly driver;
  private revision = 0;
  private paused = false;
  private disposed = false;
  private epoch: string;
  private readonly controllers: ReadonlyMap<string, string>;
  private readonly inputProcessing: SimulationInputProcessing;
  private readonly unsubscribeTicks: () => void;

  constructor(
    private readonly simulation: FixedStepSimulation<S, I>,
    private readonly rules: SimulationAuthorityRules<S, I>,
    private readonly ports: SimulationAuthorityPorts<S>
  ) {
    if (rules.epoch.length === 0 || rules.epoch.length > 256)
      throw new Error('invalid simulation epoch');
    this.controllers = new Map(rules.controllers);
    this.epoch = rules.epoch;
    this.inputProcessing = new SimulationInputProcessing(
      simulation.options.maxQueuedInputs
    );
    this.unsubscribeTicks = simulation.subscribeTicks((tick, inputs) => {
      if (inputs.length === 0 && !this.inputProcessing.pendingSamples()) return;
      const samples = this.inputProcessing.applied(
        tick,
        inputs,
        ports.clock.now()
      );
      if (samples.length > 0) ports.inputProcessed(samples);
    });
    this.driver = driveSimulation(simulation, {
      ...ports,
      publish: (snapshot) => this.publishSnapshot(snapshot),
      onError: (error) => {
        this.disposed = true;
        this.inputProcessing.clear();
        this.unsubscribeTicks();
        ports.onError(error);
      },
    });
  }

  receive(command: RoomCommand, identity: string): RoomError | null {
    const receivedAt = this.ports.clock.now();
    if (this.disposed) return this.refuse('this game is no longer running');
    if (RequestSimulationSnapshot.is(command.payload)) {
      this.publish([identity]);
      return null;
    }
    if (!SubmitSimulationInput.is(command.payload))
      return {
        type: ROOM_ERROR_TYPE.invalidCommand,
        reason: 'unknown simulation input',
      };
    return this.submit(command.payload.payload, identity, receivedAt);
  }

  private submit(
    input: SimulationInputPayload,
    identity: string,
    receivedAt: number
  ): RoomError | null {
    const admission = this.admissionRefusal(input, identity);
    if (admission !== null) return admission;
    const value = this.rules.parseInput(input.value);
    if (value === null)
      return this.refused('invalid', 'invalid game control', {
        type: ROOM_ERROR_TYPE.invalidCommand,
        reason: 'invalid game control',
      });
    if (this.simulation.seen(input.playerId, input.sequence)) return null;
    if (this.belongsToOtherRound(value))
      return this.refused('round', 'this input belongs to an earlier round');
    const scheduled = this.schedule({ ...input, value });
    if ('refusal' in scheduled) return scheduled.refusal;
    return this.enqueued(scheduled, receivedAt);
  }

  private admissionRefusal(
    input: SimulationInputPayload,
    identity: string
  ): RoomError | null {
    if (input.epoch !== this.epoch)
      return this.refused('epoch', 'this input belongs to an earlier game');
    if (this.controllers.get(input.playerId) !== identity)
      return this.refused('owner', 'only the player controls this side', {
        type: ROOM_ERROR_TYPE.unauthorized,
        reason: 'only the player controls this side',
      });
    if (this.paused) return this.refused('paused', 'this game is paused');
    return null;
  }

  private belongsToOtherRound(value: I): boolean {
    const rounds = this.rules.rounds;
    return (
      rounds !== undefined &&
      rounds.ofInput(value) !== rounds.current(this.simulation.current())
    );
  }

  private enqueued(
    scheduled: SimulationInput<I>,
    receivedAt: number
  ): RoomError | null {
    const at = this.simulation.committedTick();
    const result = this.simulation.enqueue(scheduled);
    if (result.accepted) {
      this.inputProcessing.record(scheduled, receivedAt);
      this.relay(scheduled, at);
    }
    if (result.accepted || result.reason === 'duplicate') return null;
    if (result.reason === 'full')
      return this.refused('full', 'too many controls', {
        type: ROOM_ERROR_TYPE.rateLimited,
      });
    if (result.reason === 'invalid')
      return this.refused('invalid', 'invalid game control', {
        type: ROOM_ERROR_TYPE.invalidCommand,
        reason: 'invalid game control',
      });
    return this.refused(result.reason, `input ${result.reason}`);
  }

  private schedule(
    input: SimulationInput<I>
  ): SimulationInput<I> | { readonly refusal: RoomError } {
    const policy = this.rules.input;
    const committed = this.simulation.committedTick();
    if (policy?.mode !== 'commands') return this.held(input, committed);
    if (input.tick - committed > this.commandLeadTicks())
      return { refusal: this.refused('future', 'input future') };
    if (committed - input.tick > policy.maxAgeTicks)
      return { refusal: this.refused('late', 'input late') };
    if (
      this.simulation.pendingFor(input.playerId) >= policy.maxPendingPerPlayer
    )
      return {
        refusal: this.refused('full', 'too many controls', {
          type: ROOM_ERROR_TYPE.rateLimited,
        }),
      };
    return input.tick > committed ? input : { ...input, tick: committed + 1 };
  }

  private commandLeadTicks(): number {
    const options = this.simulation.options;
    return Math.min(
      options.maxInputLeadTicks,
      Math.ceil((options.tickRate * COMMAND_LEAD_MS) / 1000)
    );
  }

  private relay(input: SimulationInput<I>, at: number): void {
    this.ports.relay?.(
      SimulationInputRelayed({
        version: 1,
        epoch: this.epoch,
        playerId: input.playerId,
        sequence: input.sequence,
        tick: input.tick,
        value: input.value,
        at,
      })
    );
  }

  private held(
    input: SimulationInput<I>,
    committed: number
  ): SimulationInput<I> | { readonly refusal: RoomError } {
    if (input.tick > committed) return input;
    const options = this.simulation.options;
    const tolerance = Math.min(
      options.maxInputLeadTicks,
      Math.ceil((options.tickRate * HELD_CONTROL_LATE_MS) / 1000)
    );
    if (committed - input.tick >= tolerance)
      return { refusal: this.refused('late', 'input late') };
    return { ...input, tick: committed + 1 };
  }

  publish(audience?: readonly string[]): void {
    if (this.disposed) return;
    this.publishSnapshot(this.simulation.snapshot(), audience);
  }

  private publishSnapshot(
    snapshot: SimulationSnapshot<S>,
    audience?: readonly string[]
  ): void {
    if (this.disposed) return;
    this.revision += 1;
    this.ports.publish(
      SimulationStateChanged({
        version: 1,
        epoch: this.epoch,
        revision: this.revision,
        tick: snapshot.tick,
        state: this.rules.codec.encode(snapshot.state),
        acknowledged: snapshot.acknowledged,
        paused: this.paused,
      }),
      audience
    );
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) return;
    this.paused = paused;
    this.inputProcessing.clear();
    this.simulation.restore(this.simulation.snapshot());
    this.simulation.setPaused(paused);
    this.driver.resetElapsed();
    if (paused) this.driver.suspend();
    else this.driver.resume();
    this.publish();
  }

  dispose(): void {
    this.disposed = true;
    this.inputProcessing.clear();
    this.unsubscribeTicks();
    this.driver.stop();
  }

  resetInputEpoch(epoch: string): void {
    if (epoch.length === 0 || epoch.length > 256)
      throw new Error('invalid simulation input epoch');
    this.epoch = epoch;
    this.inputProcessing.clear();
    this.simulation.restore(this.simulation.snapshot());
  }

  private refuse(reason: string): RoomError {
    return { type: ROOM_ERROR_TYPE.conflict, reason };
  }

  private refused(
    kind: SimulationInputRefusal,
    reason: string,
    error: RoomError = this.refuse(reason)
  ): RoomError {
    this.ports.inputRefused?.(kind);
    return error;
  }
}
