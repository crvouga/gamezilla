import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import type {
  CommandDedupOutcome,
  RoomStorage,
} from '@pkgs/room-root-shared-ts/server-core-storage';
import type { LogEntry, RoomError } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';

export type StorageCapabilities = {
  readonly multiTopic: boolean;
  readonly durable: boolean;
  readonly injectsStorageFaults: boolean;
};

export type StorageFixture = {
  readonly storage: RoomStorage;
  readonly reopen: () => RoomStorage;
  readonly failNextCommit: (kind: 'before' | 'after') => void;
};

export type StorageFactory = () => StorageFixture;

export type StorageConformanceCase = {
  readonly id: string;
  readonly requires: keyof StorageCapabilities | null;
  readonly guarantee: string;
  readonly run: (make: StorageFactory) => Promise<void>;
};

const TOPIC = 'room:conformance';
const OTHER_TOPIC = 'room:other';
const EVENT = asKeyword('conformance/event');

function entry(seq: number): LogEntry {
  return { seq, event: { type: EVENT, payload: { seq } } };
}

function entries(from: number, count: number): LogEntry[] {
  return Array.from({ length: count }, (_, index) => entry(from + index));
}

function must(condition: boolean, message: string): void {
  if (!condition) throw new Error(`storage contract violated: ${message}`);
}

function same(actual: unknown, expected: unknown, message: string): void {
  must(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
  );
}

async function refuses(attempt: () => Promise<unknown>): Promise<boolean> {
  try {
    await attempt();
    return false;
  } catch {
    return true;
  }
}

const REFUSAL: RoomError = {
  type: ROOM_ERROR_TYPE.conflict,
  reason: 'first verdict',
};
const LATER_REFUSAL: RoomError = {
  type: ROOM_ERROR_TYPE.conflict,
  reason: 'later verdict',
};

function rejected(error: RoomError): CommandDedupOutcome {
  return { kind: 'rejected', error };
}

async function seqs(
  storage: RoomStorage,
  after = 0,
  limit?: number
): Promise<number[]> {
  const loaded = await storage.loadEventsAfter(TOPIC, after, limit);
  return loaded.map((item) => item.seq);
}

export const STORAGE_CONFORMANCE_CASES: readonly StorageConformanceCase[] = [
  {
    id: 'empty-room-is-empty',
    requires: null,
    guarantee:
      'An unused room has tip 0, no events, no verdicts, no checkpoint.',
    run: async (make) => {
      const { storage } = make();
      same(await storage.getLastSeq(TOPIC), 0, 'tip');
      same(await seqs(storage), [], 'events');
      same(await storage.getDedupOutcome(TOPIC, 'any'), null, 'verdict');
      same(await storage.loadLiveCheckpoint(TOPIC), null, 'checkpoint');
    },
  },
  {
    id: 'commits-extend-the-log-in-order',
    requires: null,
    guarantee:
      'Committed entries read back in sequence order; the tip is the highest sequence; reads after a sequence return only later entries.',
    run: async (make) => {
      const { storage } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 2));
      await storage.commitCommand(TOPIC, 'b', entries(3, 1));
      same(await storage.getLastSeq(TOPIC), 3, 'tip');
      same(await seqs(storage), [1, 2, 3], 'all');
      same(await seqs(storage, 1), [2, 3], 'after 1');
      same(await seqs(storage, 3), [], 'after tip');
    },
  },
  {
    id: 'reads-honor-the-page-limit',
    requires: null,
    guarantee:
      'A bounded read returns at most the limit, from the requested start, so a sync request costs one page.',
    run: async (make) => {
      const { storage } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 6));
      same(await seqs(storage, 0, 4), [1, 2, 3, 4], 'first page');
      same(await seqs(storage, 4, 4), [5, 6], 'second page');
      same(await seqs(storage, 0, 1), [1], 'single');
    },
  },
  {
    id: 'a-gap-is-refused-and-writes-nothing',
    requires: null,
    guarantee:
      'A batch that does not continue the log contiguously is refused whole: no entry and no verdict is stored.',
    run: async (make) => {
      const { storage } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 1));
      must(
        await refuses(() => storage.commitCommand(TOPIC, 'gap', entries(3, 1))),
        'a gap must be refused'
      );
      must(
        await refuses(() =>
          storage.commitCommand(TOPIC, 'hole', [entry(2), entry(4)])
        ),
        'a hole inside a batch must be refused'
      );
      same(await seqs(storage), [1], 'log');
      same(await storage.getDedupOutcome(TOPIC, 'gap'), null, 'gap verdict');
      same(await storage.getDedupOutcome(TOPIC, 'hole'), null, 'hole verdict');
    },
  },
  {
    id: 'a-decided-id-commits-once',
    requires: null,
    guarantee:
      'Recommitting an id that already committed is a no-op, whatever entries accompany it.',
    run: async (make) => {
      const { storage } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 1));
      await storage.commitCommand(TOPIC, 'a', entries(1, 1));
      await storage.commitCommand(TOPIC, 'a', entries(2, 1));
      same(await seqs(storage), [1], 'log');
      same(
        await storage.getDedupOutcome(TOPIC, 'a'),
        { kind: 'committed', entries: entries(1, 1) },
        'verdict'
      );
    },
  },
  {
    id: 'a-refused-id-cannot-later-commit',
    requires: null,
    guarantee:
      'An id with a stored refusal cannot commit: the attempt fails and changes nothing, so a refusal cannot be turned into a silent no-op that advances a caller past storage.',
    run: async (make) => {
      const { storage } = make();
      await storage.putDedupOutcome(TOPIC, 'r', rejected(REFUSAL) as never);
      must(
        await refuses(() => storage.commitCommand(TOPIC, 'r', entries(1, 1))),
        'committing a refused id must fail'
      );
      same(await seqs(storage), [], 'log');
      same(await storage.getLastSeq(TOPIC), 0, 'tip');
      same(
        await storage.getDedupOutcome(TOPIC, 'r'),
        rejected(REFUSAL),
        'verdict'
      );
    },
  },
  {
    id: 'the-first-refusal-stands',
    requires: null,
    guarantee:
      'Storing a refusal never replaces an earlier verdict, committed or refused.',
    run: async (make) => {
      const { storage } = make();
      await storage.putDedupOutcome(TOPIC, 'r', rejected(REFUSAL) as never);
      await storage.putDedupOutcome(
        TOPIC,
        'r',
        rejected(LATER_REFUSAL) as never
      );
      same(
        await storage.getDedupOutcome(TOPIC, 'r'),
        rejected(REFUSAL),
        'refusal'
      );
      await storage.commitCommand(TOPIC, 'c', entries(1, 1));
      await storage.putDedupOutcome(TOPIC, 'c', rejected(REFUSAL) as never);
      same(
        await storage.getDedupOutcome(TOPIC, 'c'),
        { kind: 'committed', entries: entries(1, 1) },
        'committed'
      );
    },
  },
  {
    id: 'acknowledged-work-survives-a-restart',
    requires: 'durable',
    guarantee:
      'Everything a completed call acknowledged is visible after the storage is reopened.',
    run: async (make) => {
      const { storage, reopen } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 2));
      await storage.putDedupOutcome(TOPIC, 'r', rejected(REFUSAL) as never);
      const reopened = reopen();
      same(await seqs(reopened), [1, 2], 'log');
      same(await reopened.getLastSeq(TOPIC), 2, 'tip');
      same(
        await reopened.getDedupOutcome(TOPIC, 'r'),
        rejected(REFUSAL),
        'refusal'
      );
      same(
        (await reopened.getDedupOutcome(TOPIC, 'a'))?.kind,
        'committed',
        'committed verdict'
      );
    },
  },
  {
    id: 'an-interrupted-commit-is-all-or-nothing',
    requires: 'injectsStorageFaults',
    guarantee:
      'A commit that fails before it is durable leaves no entry and no verdict; a commit whose reply is lost is durable and its retry is a no-op.',
    run: async (make) => {
      const fixture = make();
      fixture.failNextCommit('before');
      must(
        await refuses(() =>
          fixture.storage.commitCommand(TOPIC, 'a', entries(1, 3))
        ),
        'the interrupted commit must surface'
      );
      const afterFailure = fixture.reopen();
      same(await seqs(afterFailure), [], 'log after failure');
      same(
        await afterFailure.getDedupOutcome(TOPIC, 'a'),
        null,
        'verdict after failure'
      );
      await afterFailure.commitCommand(TOPIC, 'a', entries(1, 3));
      same(await seqs(afterFailure), [1, 2, 3], 'retry');
      fixture.failNextCommit('after');
      must(
        await refuses(() =>
          afterFailure.commitCommand(TOPIC, 'b', entries(4, 1))
        ),
        'a lost reply must surface'
      );
      const afterLostReply = fixture.reopen();
      same(
        await seqs(afterLostReply),
        [1, 2, 3, 4],
        'durable despite lost reply'
      );
      await afterLostReply.commitCommand(TOPIC, 'b', entries(4, 1));
      same(await seqs(afterLostReply), [1, 2, 3, 4], 'retry is a no-op');
    },
  },
  {
    id: 'a-checkpoint-binds-to-the-tip',
    requires: null,
    guarantee:
      'A live checkpoint is replaced only against the current tip; a stale tip changes nothing; null clears.',
    run: async (make) => {
      const { storage } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 2));
      const payload = { type: EVENT, payload: { tick: 1 } };
      same(
        await storage.replaceLiveCheckpoint(TOPIC, 1, payload),
        false,
        'stale tip'
      );
      same(await storage.loadLiveCheckpoint(TOPIC), null, 'unchanged');
      same(
        await storage.replaceLiveCheckpoint(TOPIC, 2, payload),
        true,
        'current tip'
      );
      same(
        (await storage.loadLiveCheckpoint(TOPIC))?.payload,
        payload,
        'stored'
      );
      same(await storage.replaceLiveCheckpoint(TOPIC, 2, null), true, 'clear');
      same(await storage.loadLiveCheckpoint(TOPIC), null, 'cleared');
    },
  },
  {
    id: 'rooms-do-not-share-state',
    requires: 'multiTopic',
    guarantee:
      'One storage serving several rooms keeps their logs and verdicts apart.',
    run: async (make) => {
      const { storage } = make();
      await storage.commitCommand(TOPIC, 'a', entries(1, 2));
      await storage.putDedupOutcome(
        OTHER_TOPIC,
        'r',
        rejected(REFUSAL) as never
      );
      same(await storage.getLastSeq(OTHER_TOPIC), 0, 'other tip');
      same(await storage.loadEventsAfter(OTHER_TOPIC, 0), [], 'other events');
      same(
        await storage.getDedupOutcome(OTHER_TOPIC, 'a'),
        null,
        'other verdict'
      );
      same(await storage.getDedupOutcome(TOPIC, 'r'), null, 'first verdict');
    },
  },
];

export function applicableCases(
  capabilities: StorageCapabilities
): readonly StorageConformanceCase[] {
  return STORAGE_CONFORMANCE_CASES.filter(
    (item) => item.requires === null || capabilities[item.requires]
  );
}
