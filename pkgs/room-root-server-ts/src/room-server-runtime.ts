import type { RoomServerConfig } from '@pkgs/room-root-shared-ts/room-server-types';
import type {
  LiveRoomPorts,
  LiveRoomRuntime,
} from '@pkgs/room-root-shared-ts/runtime';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type {
  RoomActor,
  RoomCommand,
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { LiveCheckpointWriter } from './room-server-live-checkpoint';

export function roomRuntimePorts<C extends RoomCommandPayload>(args: {
  readonly storage: RoomStorage;
  readonly topic: string;
  readonly broadcast: LiveRoomPorts<C>['broadcast'];
  readonly enqueue: <T>(work: () => Promise<T>) => Promise<T>;
  readonly tip: () => number;
  readonly acceptsCheckpoint: (payload: RoomCommandPayload) => boolean;
  readonly inject: (id: string, payload: C) => Promise<void>;
  readonly onError: (error: unknown) => void;
}): Pick<
  LiveRoomPorts<C>,
  'broadcast' | 'commitCommand' | 'enqueue' | 'saveLiveState'
> {
  const writer = new LiveCheckpointWriter(args);
  return {
    saveLiveState: (payload) => writer.write(payload),
    broadcast: args.broadcast,
    commitCommand: (id, payload) =>
      args.enqueue(async () => {
        await args.inject(id, payload);
        const outcome = await args.storage.getDedupOutcome(args.topic, id);
        if (outcome?.kind === 'rejected')
          throw new Error(
            'reason' in outcome.error
              ? outcome.error.reason
              : 'live game checkpoint was refused'
          );
      }),
    enqueue: (work) => {
      args
        .enqueue(async () => {
          work();
        })
        .catch(args.onError);
    },
  };
}

export class RoomServerRuntime<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> {
  private session: LiveRoomRuntime<S, C, Identity> | null = null;
  private ready = false;
  private disposed = false;
  private actors: readonly RoomActor[] = [];

  constructor(
    private readonly config: RoomServerConfig<S, C, E, Identity>,
    private readonly ports: Pick<
      LiveRoomPorts<C>,
      'broadcast' | 'commitCommand' | 'enqueue' | 'saveLiveState'
    >
  ) {}

  private createSession(): void {
    if (this.disposed) return;
    const create = this.config.module.live?.start;
    if (this.session === null && create !== undefined) {
      const config = this.config;
      this.session = create({
        ...this.ports,
        ...(config.readRoom === undefined ? {} : { readRoom: config.readRoom }),
        clock: config.clock,
        get timers() {
          if (config.timers === undefined)
            throw new Error('room runtime requires injected timers');
          return config.timers;
        },
        onError: (error) => this.report(error),
      });
      this.session.presenceChanged?.(this.actors);
    }
  }

  recover(state: S, payload: RoomCommandPayload): C | null {
    this.createSession();
    return this.session?.recoverCommand?.(state, payload) ?? null;
  }

  reset(): void {
    this.session?.dispose();
    this.session = null;
    this.ready = false;
  }

  start(state: S): void {
    this.ready = true;
    this.update(state);
  }

  update(state: S): void {
    if (!this.ready || this.disposed) return;
    this.createSession();
    this.session?.stateChanged(state);
  }

  receive(
    command: RoomCommand,
    identity: Identity,
    actor: RoomActor
  ): Promise<RoomError | null> | RoomError | null {
    if (this.session !== null)
      return this.session.receiveSignal(command, identity, actor);
    return {
      type: ROOM_ERROR_TYPE.invalidCommand,
      reason: 'this room does not accept signals',
    };
  }

  commandState(state: S): S {
    return this.session?.projectState?.(state) ?? state;
  }

  presence(actors: readonly RoomActor[]): void {
    this.actors = actors;
    this.session?.presenceChanged?.(actors);
  }

  dispose(): void {
    this.disposed = true;
    this.session?.dispose();
    this.session = null;
  }

  report(error: unknown): void {
    if (this.config.onError === undefined) throw error;
    this.config.onError(error);
  }
}
