import { present } from '@pkgs/assert-root-shared-ts/present';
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
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

type TopicState = {
  entries: LogEntry[];
  dedup: Map<string, CommandDedupOutcome>;
  liveState: RoomLiveState | null;
};

export type RoomStorageTopicSnapshot = {
  readonly liveState: RoomLiveState | null;
  readonly lastSeq: number;
  readonly entries: readonly LogEntry[];
  readonly dedupSize: number;
  readonly dedup?: Readonly<Record<string, CommandDedupOutcome>>;
};

export type RoomStorageTopicReplace = {
  readonly liveState: RoomLiveState | null;
  readonly entries: readonly LogEntry[];
  readonly dedup: Readonly<Record<string, CommandDedupOutcome>>;
};

export class InMemoryRoomStorage implements RoomStorage {
  private readonly topics = new Map<string, TopicState>();

  async eraseIdentity(
    topic: string,
    erasure: RoomIdentityErasure,
    invalidation: { commandId: string; entry: LogEntry }
  ): Promise<void> {
    const current: RoomStorageTopicSnapshot = this.exportTopic(topic) ?? {
      lastSeq: 0,
      dedupSize: 0,
      entries: [],
      dedup: {},
      liveState: null,
    };
    if (current.dedup?.[invalidation.commandId] !== undefined) return;
    const next = eraseRoomIdentity(
      {
        liveState: current.liveState,
        entries: [...current.entries, invalidation.entry],
        dedup: {
          ...current.dedup,
          [invalidation.commandId]: {
            kind: 'committed' as const,
            entries: [invalidation.entry],
          },
        },
      },
      erasure
    );
    this.replaceTopic(topic, next);
  }

  private getOrCreate(topic: string): TopicState {
    let s = this.topics.get(topic);
    if (s === undefined) {
      s = { entries: [], dedup: new Map(), liveState: null };
      this.topics.set(topic, s);
    }
    return s;
  }

  listTopics(): readonly string[] {
    return [...this.topics.keys()];
  }

  snapshotTopic(topic: string): RoomStorageTopicSnapshot | null {
    const s = this.topics.get(topic);
    if (s === undefined) return null;
    const lastSeq =
      s.entries.length === 0
        ? 0
        : present(
            s.entries[s.entries.length - 1],
            's.entries[s.entries.length - 1]'
          ).seq;
    return {
      liveState: structuredClone(s.liveState),
      lastSeq,
      entries: [...s.entries],
      dedupSize: s.dedup.size,
    };
  }

  exportTopic(topic: string): RoomStorageTopicSnapshot | null {
    const s = this.topics.get(topic);
    if (s === undefined) return null;
    const lastSeq =
      s.entries.length === 0
        ? 0
        : present(
            s.entries[s.entries.length - 1],
            's.entries[s.entries.length - 1]'
          ).seq;
    const dedup: Record<string, CommandDedupOutcome> = {};
    for (const [k, v] of s.dedup) dedup[k] = v;
    return {
      liveState: structuredClone(s.liveState),
      lastSeq,
      entries: [...s.entries],
      dedupSize: s.dedup.size,
      dedup,
    };
  }

  replaceTopic(topic: string, next: RoomStorageTopicReplace): void {
    const dedup = new Map<string, CommandDedupOutcome>();
    for (const [k, v] of Object.entries(next.dedup)) {
      dedup.set(k, v);
    }
    this.topics.set(topic, {
      liveState: structuredClone(next.liveState),
      entries: [...next.entries],
      dedup,
    });
  }

  clearTopic(topic: string): void {
    this.topics.delete(topic);
  }

  async loadLiveState(topic: string): Promise<RoomLiveState | null> {
    return parseRoomLiveState(this.topics.get(topic)?.liveState);
  }

  async replaceLiveState(
    topic: string,
    expectedSeq: number,
    payload: Message | null,
    revision?: number
  ): Promise<boolean> {
    const current = this.getOrCreate(topic);
    if ((current.entries.at(-1)?.seq ?? 0) !== expectedSeq) return false;
    if (supersededLiveState(current.liveState, expectedSeq, revision))
      return false;
    current.liveState =
      payload === null ? null : roomLiveState(expectedSeq, payload, revision);
    return true;
  }

  async loadEventsAfter(
    topic: string,
    afterSeq: number,
    limit?: number
  ): Promise<LogEntry[]> {
    const after = this.getOrCreate(topic).entries.filter(
      (e) => e.seq > afterSeq
    );
    return limit === undefined ? after : after.slice(0, limit);
  }

  async getLastSeq(topic: string): Promise<number> {
    const s = this.topics.get(topic);
    if (s === undefined || s.entries.length === 0) return 0;
    return present(
      s.entries[s.entries.length - 1],
      's.entries[s.entries.length - 1]'
    ).seq;
  }

  async commitCommand(
    topic: string,
    commandId: string,
    newEntries: LogEntry[]
  ): Promise<void> {
    const s = this.getOrCreate(topic);
    const decided = s.dedup.get(commandId);
    if (decided?.kind === 'committed') return;
    if (decided !== undefined)
      throw new Error(`commitCommand: ${commandId} was already refused`);
    const last = s.entries[s.entries.length - 1]?.seq ?? 0;
    let expect = last + 1;
    for (const e of newEntries) {
      if (e.seq !== expect) {
        throw new Error(`commitCommand: seq gap expect ${expect} got ${e.seq}`);
      }
      expect++;
    }
    s.entries.push(...newEntries);
    s.dedup.set(commandId, { kind: 'committed', entries: [...newEntries] });
  }

  async getDedupOutcome(
    topic: string,
    commandId: string
  ): Promise<CommandDedupOutcome | null> {
    const s = this.topics.get(topic);
    if (s === undefined) return null;
    return s.dedup.get(commandId) ?? null;
  }

  async putDedupOutcome(
    topic: string,
    commandId: string,
    outcome: Extract<CommandDedupOutcome, { kind: 'rejected' }>
  ): Promise<void> {
    const s = this.getOrCreate(topic);
    if (!s.dedup.has(commandId)) s.dedup.set(commandId, outcome);
  }
}
