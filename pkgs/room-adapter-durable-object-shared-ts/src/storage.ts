import type { Message } from '@pkgs/message-shared-ts/message';
import {
  parseRoomLiveState,
  type RoomLiveState,
  roomLiveState,
  supersededLiveState,
} from '@pkgs/room-root-shared-ts/live-state';
import type { RoomIdentityErasure } from '@pkgs/room-root-shared-ts/room-service';
import { eraseRoomIdentity } from '@pkgs/room-root-shared-ts/room-service';
import type {
  CommandDedupOutcome,
  RoomStorage,
} from '@pkgs/room-root-shared-ts/server-core-storage';
import type { LogEntry, RoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type { RoomDoKeyNs } from './storage-keys';
import { dedupKey, eventKey, roomDoKeyNs } from './storage-keys';
import type { RoomDoMeta } from './storage-migrate';
import { migrateLegacyBlobToV3, putEntriesBatched } from './storage-migrate';
import type { DurableObjectKvStorage } from './types';

export class DurableObjectRoomStorage implements RoomStorage {
  private readonly ns: RoomDoKeyNs;
  private migratePromise: Promise<void> | null = null;
  private migrated = false;
  private lastSeq: number | null = null;

  constructor(
    private readonly kv: DurableObjectKvStorage,
    moduleName?: RoomModuleName
  ) {
    this.ns = roomDoKeyNs(moduleName);
  }

  private ensureV3(): Promise<void> | void {
    if (this.migrated) return;
    if (this.migratePromise === null) {
      this.migratePromise = this.runMigrateIfNeeded();
    }
    return this.migratePromise;
  }

  private async runMigrateIfNeeded(): Promise<void> {
    const meta = await this.kv.get<RoomDoMeta>(this.ns.meta);
    if (meta === undefined) await migrateLegacyBlobToV3(this.kv, this.ns);
    this.migrated = true;
  }

  async loadEventsAfter(
    _topic: string,
    afterSeq: number,
    limit?: number
  ): Promise<LogEntry[]> {
    await this.ensureV3();
    const listed = await this.kv.list<LogEntry>({
      prefix: this.ns.eventPrefix,
      startAfter: eventKey(this.ns, afterSeq),
      ...(limit === undefined ? {} : { limit }),
    });
    return [...listed.values()];
  }

  async loadLiveState(_topic: string): Promise<RoomLiveState | null> {
    await this.ensureV3();
    return parseRoomLiveState(await this.kv.get(this.ns.liveState));
  }

  async replaceLiveState(
    _topic: string,
    expectedSeq: number,
    payload: Message | null,
    revision?: number
  ): Promise<boolean> {
    await this.ensureV3();
    const liveState =
      payload === null ? null : roomLiveState(expectedSeq, payload, revision);
    return this.kv.transaction(async (tx) => {
      const [meta, previous] = await Promise.all([
        tx.get<RoomDoMeta>(this.ns.meta),
        revision === undefined
          ? undefined
          : tx.get<RoomLiveState>(this.ns.liveState),
      ]);
      if ((meta?.lastSeq ?? 0) !== expectedSeq) {
        this.lastSeq = null;
        return false;
      }
      if (supersededLiveState(previous, expectedSeq, revision)) return false;
      if (liveState === null) await tx.delete(this.ns.liveState);
      else await tx.put(this.ns.liveState, liveState);
      return true;
    });
  }

  async eraseIdentity(
    _topic: string,
    erasure: RoomIdentityErasure,
    invalidation: { commandId: string; entry: LogEntry }
  ): Promise<void> {
    await this.ensureV3();
    await this.kv.transaction(async (tx) => {
      if (
        (await tx.get(dedupKey(this.ns, invalidation.commandId))) !== undefined
      )
        return;
      for (const prefix of [this.ns.eventPrefix, this.ns.dedupPrefix]) {
        const entries = await tx.list({ prefix });
        const batch: Record<string, unknown> = {};
        for (const [key, value] of entries) {
          const nextKey = eraseRoomIdentity(key, erasure);
          if (nextKey !== key) await tx.delete(key);
          batch[nextKey] = eraseRoomIdentity(value, erasure);
        }
        await putEntriesBatched(tx, batch);
      }
      const liveState = await tx.get<RoomLiveState>(this.ns.liveState);
      if (liveState !== undefined)
        await tx.put(this.ns.liveState, eraseRoomIdentity(liveState, erasure));
      await tx.put({
        [eventKey(this.ns, invalidation.entry.seq)]: invalidation.entry,
        [dedupKey(this.ns, invalidation.commandId)]: {
          kind: 'committed',
          entries: [invalidation.entry],
        } satisfies CommandDedupOutcome,
        [this.ns.meta]: {
          lastSeq: invalidation.entry.seq,
        } satisfies RoomDoMeta,
      });
    });
    this.lastSeq = null;
  }

  async getLastSeq(_topic: string): Promise<number> {
    await this.ensureV3();
    return this.readLastSeq();
  }

  async commitCommand(
    _topic: string,
    commandId: string,
    newEntries: LogEntry[]
  ): Promise<void> {
    await this.ensureV3();
    const decided = await this.getDedupOutcome(_topic, commandId);
    if (decided?.kind === 'committed') return;
    if (decided !== null)
      throw new Error(
        `DurableObjectRoomStorage.commitCommand: ${commandId} was already refused`
      );
    const prevLast = await this.readLastSeq();
    let expect = prevLast + 1;
    const batch: Record<string, unknown> = {};
    for (const e of newEntries) {
      if (e.seq !== expect) {
        throw new Error(
          `DurableObjectRoomStorage.commitCommand: expected seq ${String(expect)}, got ${String(e.seq)}`
        );
      }
      batch[eventKey(this.ns, e.seq)] = e;
      expect++;
    }
    const lastSeq = newEntries.at(-1)?.seq ?? prevLast;
    batch[this.ns.meta] = { lastSeq } satisfies RoomDoMeta;
    batch[dedupKey(this.ns, commandId)] = {
      kind: 'committed',
      entries: newEntries,
    } satisfies CommandDedupOutcome;
    try {
      await this.kv.transaction((tx) => putEntriesBatched(tx, batch));
    } catch (error) {
      this.lastSeq = null;
      throw error;
    }
    this.lastSeq = lastSeq;
  }

  async getDedupOutcome(
    _topic: string,
    commandId: string
  ): Promise<CommandDedupOutcome | null> {
    await this.ensureV3();
    const outcome = await this.kv.get<CommandDedupOutcome>(
      dedupKey(this.ns, commandId)
    );
    return outcome ?? null;
  }

  async putDedupOutcome(
    _topic: string,
    commandId: string,
    outcome: Extract<CommandDedupOutcome, { kind: 'rejected' }>
  ): Promise<void> {
    await this.ensureV3();
    if ((await this.getDedupOutcome(_topic, commandId)) !== null) return;
    await this.kv.put(dedupKey(this.ns, commandId), outcome);
  }

  private async readLastSeq(): Promise<number> {
    if (this.lastSeq !== null) return this.lastSeq;
    const meta = await this.kv.get<RoomDoMeta>(this.ns.meta);
    const lastSeq = meta?.lastSeq ?? 0;
    this.lastSeq = lastSeq;
    return lastSeq;
  }
}
