import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { ROOM_PRESENCE_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import type {
  CommandFrame,
  CommitArgs,
  RoomConnection,
  RoomConnectionOptions,
  RoomServerConfig,
} from '@pkgs/room-root-shared-ts/room-server-types';
import {
  NO_GRANTS,
  rejectedFrame,
} from '@pkgs/room-root-shared-ts/room-server-types';
import type {
  RoomIdentityErasure,
  RoomServiceReceipt,
} from '@pkgs/room-root-shared-ts/room-service';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import {
  ROOM_SERVICE_GRANT,
  ROOM_SERVICE_IDENTITY,
  withoutServiceGrant,
} from '@pkgs/room-root-shared-ts/service-identity';
import type {
  RoomActor,
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { planAvailabilityCommit } from './room-server-availability';
import { processRoomCommand } from './room-server-command';
import {
  addRoomConnection,
  connectionIdsForActor,
  hasAuthority,
  liveRoster,
  participatingRoster,
  readsHistory,
} from './room-server-connections';
import {
  type CommandAuthorizer,
  commandAuthorizer,
  type RoomDispatch,
} from './room-server-dispatch';
import { createRoomEffectDelivery } from './room-server-effects';
import {
  committedRoomEntries,
  reduceCommittedEntries,
} from './room-server-entries';
import { eraseRoomIdentity } from './room-server-erasure';
import { broadcastFrame, sendCommitted, viewOf } from './room-server-fanout';
import { loadRoomSnapshot } from './room-server-hydrate';
import { processInjectedCommand } from './room-server-inject';
import { routeRoomMessage } from './room-server-message';
import { RoomPresenceSync } from './room-server-presence';
import { restoreRoomLiveCheckpoint } from './room-server-recovery';
import { RoomServerRuntime, roomRuntimePorts } from './room-server-runtime';
import { publishRoomSignal, receiveRoomSignal } from './room-server-signals';
import {
  welcomeConnection,
  welcomeDependentConnections,
} from './room-server-welcome';

const crash: Assert = Assert.crash();

export class RoomServer<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
> {
  readonly topic: string;
  private readonly module: RoomModule<S, C, E, Identity>;
  private readonly dispatch: RoomDispatch<S, Identity>;
  private readonly storage: RoomStorage;
  private readonly authorizeCommand: CommandAuthorizer<Identity>;
  private readonly clock: Clock;
  private readonly applyCommittedEffects;
  private readonly runtime: RoomServerRuntime<S, C, E, Identity>;
  private readonly presence: RoomPresenceSync<S, Identity>;
  private readonly connections = new Map<string, RoomConnection>();
  private authorityAvailable = false;
  private chain: Promise<void> = Promise.resolve();
  private committedState: S;
  private lastSeq = 0;
  private tipKnown = false;
  private storageCommitFailed = false;

  constructor(config: RoomServerConfig<S, C, E, Identity>) {
    this.topic = config.topic;
    this.module = config.module;
    this.dispatch = config.module;
    this.storage = config.storage;
    this.authorizeCommand = commandAuthorizer(this.topic, config.authorize);
    this.clock = config.clock;
    this.applyCommittedEffects = createRoomEffectDelivery({
      handlers: [
        ...(config.effectHandlers ?? []),
        ...config.module.effects.handlers,
      ],
      topic: this.topic,
      clock: this.clock,
      injectCommand: (args) =>
        this.injectCommand({
          id: args.id,
          payload: args.payload,
          identity: args.identity,
        }),
    });
    this.runtime = new RoomServerRuntime(
      config,
      roomRuntimePorts({
        storage: this.storage,
        topic: this.topic,
        broadcast: (payload, audience) => this.publishSignal(payload, audience),
        enqueue: (work) => this.enqueue(work),
        tip: () => this.lastSeq,
        acceptsCheckpoint: (payload) =>
          this.runtime.recover(this.committedState, payload) !== null,
        inject: async (id, payload) => {
          const receipt = await this.injectSerial(
            { id, payload, identity: ROOM_SERVICE_IDENTITY },
            [ROOM_SERVICE_GRANT]
          );
          if (!receipt.ok) throw new Error(JSON.stringify(receipt.error));
        },
        onError: (error) => this.runtime.report(error),
      })
    );
    this.presence = new RoomPresenceSync<S, Identity>({
      module: this.dispatch.connections,
      state: () => this.committedState,
      roster: () => this.getRoster(),
      authorities: () =>
        [...this.connections.values()]
          .filter((connection) => connection.view.mode === 'authority')
          .map((connection) => connection.actor.id),
      now: () => this.clock.now(),
      identity: ROOM_PRESENCE_IDENTITY,
      enqueue: (work) => this.enqueue(work),
      inject: (args, grants) => this.injectSerial(args, grants),
    });
    this.committedState = config.module.commands.initialState();
  }

  getCommittedState(): S {
    return this.committedState;
  }

  publishSignal(
    payload: RoomCommandPayload,
    audience?: readonly string[]
  ): void {
    publishRoomSignal({
      connections: this.connections,
      payload,
      now: this.clock.now(),
      audience,
    });
  }

  readCommittedState(): Promise<S> {
    return this.enqueue(async () => structuredClone(this.committedState));
  }

  eraseIdentity(erasure: RoomIdentityErasure): Promise<void> {
    return this.enqueue(() =>
      eraseRoomIdentity({
        storage: this.storage,
        topic: this.topic,
        erasure,
        now: this.clock.now(),
        tip: () => this.tip(),
        committed: async (entry) => {
          await this.hydrateFromStorage();
          broadcastFrame(this.connections, {
            v: WIRE_VERSION,
            kind: ROOM_WIRE_KIND.committed,
            entries: [entry],
          });
          this.disconnectActor(erasure.identity);
        },
      })
    );
  }

  async hydrateFromStorage(): Promise<void> {
    this.runtime.reset();
    const snapshot = await loadRoomSnapshot(
      this.dispatch.commands,
      this.storage,
      this.topic
    );
    this.committedState = snapshot.state;
    this.lastSeq = snapshot.lastSeq;
    this.tipKnown = true;
    if (this.module.live?.start !== undefined)
      await restoreRoomLiveCheckpoint({
        storage: this.storage,
        topic: this.topic,
        state: this.committedState,
        lastSeq: this.lastSeq,
        recover: (state, payload) => this.runtime.recover(state, payload),
        inject: async (id, payload) => {
          const receipt = await this.injectSerial(
            { id, payload, identity: ROOM_SERVICE_IDENTITY },
            [ROOM_SERVICE_GRANT]
          );
          if (!receipt.ok)
            throw new Error('live recovery checkpoint was refused');
        },
      });
    await this.applyCommittedEffects(
      this.module.effects.recover(this.committedState)
    );
    await this.availabilitySerial(true);
    this.runtime.start(this.committedState);
  }

  setAvailability(available: boolean): Promise<void> {
    return this.enqueue(() => this.availabilitySerial(available));
  }

  private async availabilitySerial(available: boolean): Promise<void> {
    const change = await planAvailabilityCommit({
      module: this.dispatch.connections,
      storage: this.storage,
      topic: this.topic,
      state: this.committedState,
      available,
      now: this.clock.now(),
      lastSeq: this.lastSeq,
    });
    if (change !== null) await this.commit(change);
  }

  registerConnection(
    id: string,
    send: RoomConnection['send'],
    actor: RoomActor,
    options?: RoomConnectionOptions
  ): void {
    const grants = withoutServiceGrant(options?.grants ?? NO_GRANTS);
    addRoomConnection(this.connections, {
      id,
      send,
      actor,
      grants,
      view: this.dispatch.connections.view?.(grants) ?? { mode: 'full' },
    });
    if (options?.silent !== true) this.broadcastRoster();
  }

  hasConnection(id: string): boolean {
    return this.connections.has(id);
  }

  connectionIdsForActor(actorId: string, clientId: string): readonly string[] {
    return connectionIdsForActor(this.connections, actorId, clientId);
  }

  unregisterConnection(id: string): void {
    if (!this.connections.delete(id)) return;
    this.broadcastRoster();
  }

  disconnectActor(identity: string | null): void {
    for (const conn of this.connections.values())
      if (identity === null || conn.actor.id === identity)
        this.connections.delete(conn.id);
    this.broadcastRoster();
  }

  getRoster(): readonly RoomActor[] {
    return participatingRoster(this.connections);
  }

  dispose(): void {
    this.runtime.dispose();
    this.connections.clear();
  }

  broadcastRoster(): void {
    const authority = hasAuthority(this.connections);
    const returned = authority && !this.authorityAvailable;
    this.authorityAvailable = authority;
    broadcastFrame(this.connections, {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.roster,
      clients: this.getRoster(),
    });
    this.presence.note();
    const actors = liveRoster(this.connections);
    this.enqueue(async () => {
      this.runtime.presence(actors);
    }).catch((error: unknown) => this.runtime.report(error));
    if (returned)
      this.enqueue(() =>
        welcomeDependentConnections(this.connections, (id) =>
          this.sendWelcomeSerial(id, 0)
        )
      ).catch(noop);
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(() => this.runSerial(work));
    this.chain = run.then(noop, noop);
    return run;
  }

  private async runSerial<T>(work: () => Promise<T>): Promise<T> {
    this.storageCommitFailed = false;
    try {
      return await work();
    } catch (error) {
      if (this.storageCommitFailed) await this.hydrateFromStorage();
      throw error;
    }
  }

  private async tip(): Promise<number> {
    if (!this.tipKnown) {
      this.lastSeq = await this.storage.getLastSeq(this.topic);
      this.tipKnown = true;
    }
    return this.lastSeq;
  }

  private sendWelcomeSerial(
    connectionId: string,
    fromSeq: number
  ): Promise<void> {
    return welcomeConnection(
      {
        connections: this.connections,
        storage: this.storage,
        topic: this.topic,
        getRoster: () => this.getRoster(),
        tip: () => this.tip(),
        view: (conn) => viewOf(this.dispatch.commands, conn),
      },
      connectionId,
      fromSeq
    );
  }

  private async reject(
    commandId: string,
    error: RoomError,
    send: RoomConnection['send'] | null
  ): Promise<void> {
    await this.storage.putDedupOutcome(this.topic, commandId, {
      kind: 'rejected',
      error,
    });
    if (send !== null) send(rejectedFrame(commandId, error));
  }

  private async commit(args: CommitArgs<RoomEvent>): Promise<void> {
    const base = this.tipKnown ? this.lastSeq : await this.tip();
    const entries = committedRoomEntries({
      events: args.events,
      base,
      actor: args.actor,
      ts: this.clock.now(),
    });
    const state = reduceCommittedEntries(
      this.dispatch.commands,
      this.committedState,
      entries
    );
    try {
      await this.storage.commitCommand(this.topic, args.commandId, entries);
    } catch (error) {
      this.storageCommitFailed = true;
      throw error;
    }
    this.lastSeq = base + entries.length;
    this.committedState = state;
    this.runtime.update(state);
    const authority = hasAuthority(this.connections);
    sendCommitted({
      connections: this.connections,
      module: this.dispatch.commands,
      commandId: args.commandId,
      entries,
      reads: (conn) => readsHistory(conn, authority),
    });
    await this.applyCommittedEffects(args.effects);
  }

  injectCommand(args: {
    readonly id: string;
    readonly payload: RoomCommandPayload;
    readonly identity: Identity | string;
  }): Promise<void> {
    return this.enqueue(async () => {
      await this.injectSerial(args, NO_GRANTS);
    });
  }

  injectServiceCommand(args: {
    readonly id: string;
    readonly payload: RoomCommandPayload;
    readonly identity: Identity;
  }): Promise<RoomServiceReceipt> {
    return this.enqueue(() =>
      this.injectSerial(args, [ROOM_SERVICE_GRANT], () =>
        structuredClone(this.committedState)
      )
    );
  }

  private async injectSerial(
    args: {
      readonly id: string;
      readonly payload: RoomCommandPayload;
      readonly identity: Identity | string;
    },
    grants: readonly string[],
    receiptState: () => RoomState = () => this.committedState
  ): Promise<RoomServiceReceipt> {
    return processInjectedCommand({
      command: args,
      storage: this.storage,
      topic: this.topic,
      now: this.clock.now,
      state: receiptState,
      authorize: (command) =>
        this.authorizeCommand(args.identity, command, grants),
      handle: (command) =>
        this.dispatch.commands.handleCommand(
          this.runtime.commandState(this.committedState),
          command,
          args.identity
        ),
      reject: (id, error) => this.reject(id, error, null),
      commit: (commit) => this.commit(commit),
    });
  }

  private commandSerial(
    connectionId: string,
    identity: Identity,
    parsed: CommandFrame
  ): Promise<void> {
    return processRoomCommand({
      connection: this.connections.get(connectionId),
      connections: this.connections,
      storage: this.storage,
      topic: this.topic,
      parsed,
      now: this.clock.now,
      view: (conn) => viewOf(this.dispatch.commands, conn),
      authorize: (command, grants) =>
        this.authorizeCommand(identity, command, grants),
      handle: (command) =>
        this.dispatch.commands.handleCommand(
          this.runtime.commandState(this.committedState),
          command,
          identity
        ),
      reject: (id, error, send) => this.reject(id, error, send),
      commit: (args) => this.commit(args),
    });
  }

  handleClientMessage(
    connectionId: string,
    identity: Identity,
    raw: unknown
  ): Promise<void> {
    const conn = this.connections.get(connectionId);
    if (conn === undefined) return Promise.resolve();
    crash.ok(
      String(identity) === conn.actor.id,
      'handleClientMessage identity must be the identity the connection registered with',
      { connectionId, actor: conn.actor.id }
    );
    return routeRoomMessage(conn, raw, {
      sync: (fromSeq) =>
        this.enqueue(() => this.sendWelcomeSerial(connectionId, fromSeq)),
      signal: (parsed) =>
        this.enqueue(() =>
          receiveRoomSignal({
            connections: this.connections,
            connection: conn,
            command: {
              id: parsed.id,
              ts: this.clock.now(),
              payload: parsed.payload,
            },
            identity,
            now: this.clock.now,
            authorize: (command, grants) =>
              this.authorizeCommand(identity, command, grants),
            handler: (command, actorIdentity, actor) =>
              this.runtime.receive(command, actorIdentity, actor),
            live: this.module.live?.start !== undefined,
          })
        ),
      command: (parsed) =>
        this.enqueue(() => this.commandSerial(connectionId, identity, parsed)),
    });
  }
}

function noop(): void {}
