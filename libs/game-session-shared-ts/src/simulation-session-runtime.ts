import { withSimulationBots } from '@libs/game-simulation-shared-ts/simulation-bots';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import { SimulationFailure } from '@libs/game-simulation-shared-ts/simulation-failure';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Message } from '@pkgs/message-shared-ts/message';
import type {
  RoomRuntime,
  RoomRuntimePorts,
} from '@pkgs/room-root-shared-ts/runtime';
import type {
  RoomActor,
  RoomCommand,
  RoomError,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import { SimulationAuthority } from './simulation-authority';
import { rebaseSimulationCommand } from './simulation-command-state';
import {
  RecoverSimulation,
  recoverSimulation,
  type SimulationRecovery,
} from './simulation-recovery';
import { publishRecoverableSimulation } from './simulation-recovery-publish';
import {
  continuesWhenAbsent,
  SimulationRetirement,
} from './simulation-retirement';
import { SIMULATION_DISCONNECT_MS } from './simulation-session-state';
import type {
  SimulationSessionBinding,
  SimulationSessionView,
} from './simulation-session-view';

function decodeCheckpoint(view: SimulationSessionView) {
  const decoded = view.simulation.codec.decode(view.position);
  if (decoded === null) throw new Error('invalid simulation checkpoint');
  return decoded;
}

function simulationWithBots(view: SimulationSessionView) {
  const definition = view.simulation;
  return withSimulationBots(
    definition.step,
    view.bots.map((bot) => ({
      playerId: bot.side,
      input: (
        state: unknown,
        context: Parameters<typeof definition.step>[2]
      ) => {
        if (definition.bots === undefined)
          throw new Error('missing simulation bot inputs');
        return definition.bots.input(state, bot.side, bot.difficulty, context);
      },
    })),
    definition.parseInput
  );
}

export class SessionSimulation
  implements RoomRuntime<RoomState, Message, string>
{
  private view: SimulationSessionView | null = null;
  private recovery: SimulationRecovery | null = null;
  private engine: FixedStepSimulation<unknown, unknown> | null = null;
  private authority: SimulationAuthority<unknown, unknown> | null = null;
  private retirement: SimulationRetirement | null = null;
  private execution: SimulationExecution | null = null;
  private actors: readonly RoomActor[] = [];
  private pendingEpoch: string | null = null;
  private savedKey = '';
  private saving = false;
  private saveSequence = 0;
  private disposed = false;

  constructor(
    private readonly ports: Omit<RoomRuntimePorts<Message>, 'checkpoint'>,
    private readonly binding: SimulationSessionBinding
  ) {}

  recover(state: RoomState, payload: Message): Message | null {
    const view = this.binding.select(state);
    const saved = recoverSimulation(view, payload);
    return view === null || saved === null
      ? null
      : this.binding.checkpoint(view, saved.position, {
          execution: saved.execution,
          previousEpoch: saved.previousEpoch,
        });
  }

  update(state: RoomState): void {
    if (this.disposed) return;
    const view = this.binding.select(state);
    if (view === null || !view.active) {
      this.stop();
      this.view = view;
      return;
    }
    const previous = this.view;
    if (previous?.id !== view.id) this.stop();
    this.view = view;
    if (this.authority !== null) {
      this.rebase(this.authority, previous, view);
      return;
    }
    if (this.pendingEpoch !== null) {
      this.resumePending(view, this.pendingEpoch);
      return;
    }
    this.begin(view);
  }

  private rebase(
    authority: SimulationAuthority<unknown, unknown>,
    previous: SimulationSessionView | null,
    view: SimulationSessionView
  ): void {
    try {
      if (
        previous !== null &&
        this.engine !== null &&
        rebaseSimulationCommand(this.engine, previous, view)
      )
        authority.publish();
    } catch (error) {
      this.fail(error);
      return;
    }
    this.presence(this.actors);
  }

  private resumePending(
    view: SimulationSessionView,
    pendingEpoch: string
  ): void {
    if (view.execution?.epoch === pendingEpoch)
      this.launch(view, view.execution);
  }

  private begin(view: SimulationSessionView): void {
    const execution = this.beginningExecution(view);
    this.pendingEpoch = execution.epoch;
    const command = this.binding.checkpoint(view, view.position, {
      execution,
      previousEpoch: view.execution?.epoch ?? null,
    });
    this.ports
      .commit(`${execution.epoch}:begin`, command)
      .catch((error: unknown) => this.fail(error, view.id));
  }

  private beginningExecution(view: SimulationSessionView): SimulationExecution {
    const generation = (view.execution?.generation ?? 0) + 1;
    const missing = this.missing(view);
    const decoded = decodeCheckpoint(view);
    const phase = view.simulation.phase?.(decoded) ?? 'running';
    const live = missing.length === 0 || continuesWhenAbsent(view.simulation);
    return {
      epoch: `${view.id}:${generation}`,
      generation,
      inputGeneration: 0,
      tick: view.execution?.tick ?? 0,
      acknowledged: {},
      phase: live ? phase : 'paused',
      started:
        view.execution?.started === true || (live && phase === 'running'),
      missing,
      expiresAt: this.deadline(
        view,
        missing,
        view.execution?.expiresAt ?? null
      ),
    };
  }

  private launch(
    view: SimulationSessionView,
    execution: SimulationExecution
  ): void {
    const definition = view.simulation;
    const decoded = decodeCheckpoint(view);
    const initial = definition.resetInputs?.(decoded) ?? decoded;
    const retirement = continuesWhenAbsent(definition)
      ? new SimulationRetirement(definition)
      : null;
    const withBots = simulationWithBots(view);
    const step = retirement === null ? withBots : retirement.wrap(withBots);
    retirement?.absent(execution.missing, execution.tick);
    this.retirement = retirement;
    const engine = new FixedStepSimulation(initial, step, {
      ...definition.timing,
      seed: view.id,
    });
    engine.restore({
      state: initial,
      tick: execution.tick,
      acknowledged: execution.acknowledged,
    });
    this.engine = engine;
    this.execution = execution;
    this.pendingEpoch = null;
    this.savedKey = this.key();
    this.authority = this.createAuthority(view, engine);
    this.authority.setPaused(execution.phase === 'paused');
    this.presence(this.actors);
    this.authority.publish();
  }

  private createAuthority(
    view: SimulationSessionView,
    engine: FixedStepSimulation<unknown, unknown>
  ): SimulationAuthority<unknown, unknown> {
    const definition = view.simulation;
    return new SimulationAuthority(
      engine,
      {
        epoch: this.inputEpoch(),
        controllers: view.controllers,
        codec: definition.codec,
        parseInput: definition.parseInput,
        ...(definition.input === undefined ? {} : { input: definition.input }),
        ...(definition.rounds === undefined
          ? {}
          : { rounds: definition.rounds }),
      },
      {
        clock: this.ports.clock,
        timers: this.ports.timers,
        enqueue: this.ports.enqueue,
        snapshotRate: definition.timing.snapshotRate,
        publish: (message, audience) => this.publish(message, audience),
        measure: this.binding.measure,
        inputProcessed: this.binding.inputProcessed,
        onError: (error) => this.fail(error),
      }
    );
  }

  receive(command: RoomCommand, identity: string): RoomError | null {
    if (this.authority === null)
      return {
        type: ROOM_ERROR_TYPE.conflict,
        reason: 'the game is getting ready; try again shortly',
      };
    return this.authority.receive(command, identity);
  }

  project(state: RoomState): RoomState {
    if (
      this.binding.project === undefined ||
      this.engine === null ||
      this.execution === null ||
      this.view === null
    )
      return state;
    const snapshot = this.engine.snapshot();
    const phase = this.phase();
    return this.binding.project(
      state,
      this.view.simulation.codec.encode(snapshot.state),
      {
        ...this.execution,
        tick: snapshot.tick,
        acknowledged: snapshot.acknowledged,
        phase,
        started: this.execution.started || phase === 'running',
      }
    );
  }

  presence(actors: readonly RoomActor[]): void {
    this.actors = actors;
    const view = this.view;
    if (
      view === null ||
      this.authority === null ||
      this.execution === null ||
      this.engine === null
    )
      return;
    const missing = this.missing(view);
    if (missing.join(',') === this.execution.missing.join(',')) return;
    if (this.retirement !== null) {
      this.continueWithout(view, missing);
      return;
    }
    this.execution = {
      ...this.execution,
      inputGeneration: this.execution.inputGeneration + 1,
      missing,
      phase: missing.length === 0 ? 'running' : 'paused',
      expiresAt: this.deadline(view, missing, null),
    };
    const snapshot = this.engine.snapshot();
    this.engine.restore({
      ...snapshot,
      state: view.simulation.resetInputs?.(snapshot.state) ?? snapshot.state,
    });
    this.authority.resetInputEpoch(this.inputEpoch());
    this.authority.setPaused(missing.length !== 0);
    this.authority.publish();
  }

  private continueWithout(
    view: SimulationSessionView,
    missing: readonly GameSide[]
  ): void {
    const engine = present(this.engine, 'this.engine');
    for (const side of missing)
      if (!present(this.execution, 'this.execution').missing.includes(side))
        engine.discardInputs(side);
    present(this.retirement, 'this.retirement').absent(
      missing,
      engine.committedTick()
    );
    this.execution = {
      ...present(this.execution, 'this.execution'),
      missing: [...missing],
      expiresAt: this.deadline(view, missing, null),
    };
    present(this.authority, 'this.authority').publish();
  }

  private deadline(
    view: SimulationSessionView,
    missing: readonly GameSide[],
    previous: number | null
  ): number | null {
    const waits = continuesWhenAbsent(view.simulation)
      ? missing.length > 0 &&
        [...view.controllers.keys()].every((side) => missing.includes(side))
      : missing.length > 0;
    if (!waits) return null;
    return (
      previous ?? Math.floor(this.ports.clock.now()) + SIMULATION_DISCONNECT_MS
    );
  }

  private missing(view: SimulationSessionView): GameSide[] {
    if (!view.available)
      return [
        ...new Set([
          ...view.controllers.keys(),
          ...view.bots.map((bot) => bot.side),
        ]),
      ].sort();
    const present = new Set(this.actors.map((actor) => actor.id));
    return [...view.controllers]
      .filter(([, identity]) => !present.has(identity))
      .map(([side]) => side)
      .sort();
  }

  private phase(): SimulationExecution['phase'] {
    if (this.execution?.missing.length !== 0 && this.retirement === null)
      return 'paused';
    const state = present(this.engine, 'this.engine').snapshot().state;
    return (
      present(this.view, 'this.view').simulation.phase?.(state) ??
      (present(this.view, 'this.view').simulation.result(state) === null
        ? 'running'
        : 'completed')
    );
  }

  private key(): string {
    if (this.engine === null || this.execution === null || this.view === null)
      return '';
    return `${this.view.simulation.checkpointKey?.(this.engine.snapshot().state) ?? ''}:${this.phase()}:${this.execution.inputGeneration}:${this.execution.missing.join(',')}:${this.execution.expiresAt}`;
  }

  private inputEpoch(): string {
    return `${present(this.execution, 'this.execution').epoch}:${present(this.execution, 'this.execution').inputGeneration}`;
  }

  private publish(message: Message, audience?: readonly string[]): void {
    if (
      this.disposed ||
      this.view === null ||
      this.execution === null ||
      this.engine === null
    )
      return;
    if (this.saving) return;
    if (this.key() === this.savedKey) {
      this.publishRecoverable(this.view, this.execution, message, audience);
      return;
    }
    this.saveCheckpoint(this.view, this.engine, this.execution);
  }

  private publishRecoverable(
    view: SimulationSessionView,
    execution: SimulationExecution,
    message: Message,
    audience: readonly string[] | undefined
  ): void {
    publishRecoverableSimulation({
      message,
      view,
      execution,
      phase: this.phase(),
      persist: this.binding.persist,
      publish: (recovery) =>
        this.publishRecovered(view, execution.epoch, recovery, {
          message,
          audience,
        }),
      onError: (error) => this.fail(error, view.id),
    });
  }

  private publishRecovered(
    view: SimulationSessionView,
    epoch: string,
    recovery: SimulationRecovery,
    delivery: {
      readonly message: Message;
      readonly audience: readonly string[] | undefined;
    }
  ): void {
    if (
      this.disposed ||
      this.view?.id !== view.id ||
      this.execution?.epoch !== epoch
    )
      return;
    if (recoverSimulation(this.view, RecoverSimulation(recovery)) === null)
      return;
    this.recovery = recovery;
    this.ports.publish(delivery.message, delivery.audience);
  }

  private saveCheckpoint(
    view: SimulationSessionView,
    engine: FixedStepSimulation<unknown, unknown>,
    current: SimulationExecution
  ): void {
    const snapshot = engine.snapshot();
    const execution = {
      ...current,
      phase: this.phase(),
      started: current.started || this.phase() === 'running',
      tick: snapshot.tick,
      acknowledged: snapshot.acknowledged,
    };
    this.execution = execution;
    const key = this.key();
    const command = this.binding.checkpoint(
      view,
      view.simulation.codec.encode(snapshot.state),
      { execution, previousEpoch: execution.epoch }
    );
    this.saving = true;
    this.ports
      .commit(`${execution.epoch}:checkpoint:${++this.saveSequence}`, command)
      .then(
        () => {
          this.saving = false;
          this.savedKey = key;
          if (
            this.view?.id === view.id &&
            this.view.execution?.epoch === execution.epoch
          ) {
            this.authority?.publish();
          }
        },
        (error: unknown) => this.fail(error, view.id)
      );
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
  }

  private stop(): void {
    this.authority?.dispose();
    this.authority = null;
    this.retirement = null;
    this.engine = null;
    this.recovery = null;
    this.execution = null;
    this.pendingEpoch = null;
    this.savedKey = '';
    this.saving = false;
  }

  private fail(error: unknown, gameId = this.view?.id): void {
    if (
      this.disposed ||
      this.view === null ||
      this.view.id !== gameId ||
      !this.view.active
    )
      return;
    const view = this.view;
    const recovered =
      this.recovery === null
        ? null
        : recoverSimulation(view, RecoverSimulation(this.recovery));
    const execution = recovered?.execution ?? view.execution;
    const position = recovered?.position ?? view.position;
    this.stop();
    this.ports.onError(
      error instanceof SimulationFailure
        ? error.withSession({ position: view.position, bots: view.bots })
        : error
    );
    if (execution === undefined) return;
    const abandoned: SimulationExecution = {
      ...execution,
      phase: 'abandoned',
      missing: [],
      expiresAt: null,
    };
    const command = this.binding.checkpoint(view, position, {
      execution: abandoned,
      previousEpoch: execution.epoch,
    });
    this.ports
      .commit(`${execution.epoch}:failed`, command)
      .catch((failure: unknown) => this.ports.onError(failure));
  }
}
