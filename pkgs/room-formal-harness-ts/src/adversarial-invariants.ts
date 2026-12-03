import type { LogEntry } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND } from '@pkgs/room-root-shared-ts/wire';
import {
  type AdversarialWorld,
  CLIENT_CLOCK_MARKER,
  HOSTILE_IDS,
  PEOPLE,
  type Person,
  TOPIC,
} from './adversarial-world';

export type Violation = { readonly invariant: string; readonly detail: string };

type CommittedFrame = {
  readonly kind: string;
  readonly commandId?: string;
  readonly entries?: readonly LogEntry[];
};

function framesOf(world: AdversarialWorld, person: Person): CommittedFrame[] {
  return (world.frames.get(person) ?? []) as CommittedFrame[];
}

async function log(world: AdversarialWorld): Promise<readonly LogEntry[]> {
  return world.storage.loadEventsAfter(TOPIC, 0);
}

async function committedIds(
  world: AdversarialWorld,
  entries: readonly LogEntry[]
): Promise<ReadonlyMap<string, readonly LogEntry[]>> {
  const ids = new Map<string, readonly LogEntry[]>();
  const candidates = new Set<string>([
    ...world.submissions.keys(),
    ...HOSTILE_IDS,
  ]);
  for (const id of candidates) {
    const outcome = await world.storage.getDedupOutcome(TOPIC, id);
    if (outcome?.kind === 'committed') ids.set(id, outcome.entries);
  }
  void entries;
  return ids;
}

function contiguous(entries: readonly LogEntry[]): Violation | null {
  for (const [index, entry] of entries.entries())
    if (entry.seq !== index + 1)
      return {
        invariant: 'LogContiguous',
        detail: `position ${String(index + 1)} holds seq ${String(entry.seq)}`,
      };
  return null;
}

function clientTimeNeverUsed(entries: readonly LogEntry[]): Violation | null {
  const bad = entries.find((entry) => (entry.ts ?? 0) >= CLIENT_CLOCK_MARKER);
  return bad === undefined
    ? null
    : {
        invariant: 'ServerStampsTime',
        detail: `seq ${String(bad.seq)} carries a client timestamp`,
      };
}

function eachSeqOnce(
  ids: ReadonlyMap<string, readonly LogEntry[]>
): Violation | null {
  const owner = new Map<number, string>();
  for (const [id, entries] of ids)
    for (const entry of entries) {
      const prior = owner.get(entry.seq);
      if (prior !== undefined && prior !== id)
        return {
          invariant: 'NoDuplicateEffect',
          detail: `seq ${String(entry.seq)} committed by ${prior} and ${id}`,
        };
      owner.set(entry.seq, id);
    }
  return null;
}

function authorityHeld(
  world: AdversarialWorld,
  ids: ReadonlyMap<string, readonly LogEntry[]>
): Violation | null {
  for (const [id, entries] of ids) {
    const submission = world.submissions.get(id);
    if (submission === undefined) {
      return {
        invariant: 'SystemIdsNeverClientCommitted',
        detail: `${id} committed without a submission`,
      };
    }
    if (!submission.writable)
      return {
        invariant: 'DependentCannotWriteWithoutAuthority',
        detail: `${id} committed though no submitter could write`,
      };
    for (const entry of entries)
      if (!submission.people.has(entry.actor?.id as Person))
        return {
          invariant: 'OnlyAuthorizedActorsCommit',
          detail: `${id} committed as ${String(entry.actor?.id)}`,
        };
  }
  return null;
}

function hostileIdsAbsent(world: AdversarialWorld): Promise<Violation | null> {
  return (async () => {
    for (const id of HOSTILE_IDS)
      if ((await world.storage.getDedupOutcome(TOPIC, id)) !== null)
        return {
          invariant: 'SystemIdsNeverClientCommitted',
          detail: `a hostile id reached the verdict table: ${id.slice(0, 40)}`,
        };
    return null;
  })();
}

async function acknowledgedDurable(
  world: AdversarialWorld
): Promise<Violation | null> {
  for (const person of PEOPLE)
    for (const frame of framesOf(world, person)) {
      if (frame.kind !== ROOM_WIRE_KIND.committed || !frame.commandId) continue;
      const outcome = await world.storage.getDedupOutcome(
        TOPIC,
        frame.commandId
      );
      if (outcome?.kind !== 'committed')
        return {
          invariant: 'AcknowledgedNeverLost',
          detail: `${frame.commandId} was acknowledged but is not durable`,
        };
    }
  return null;
}

function secretsStayPrivate(
  world: AdversarialWorld,
  entries: readonly LogEntry[]
): Violation | null {
  const owners = new Map<string, string>();
  for (const entry of entries) {
    const event = entry.event as { type: string; payload: unknown };
    if (event.type !== 'game-room-evt/note-sealed') continue;
    const note = event.payload as { to: string; text: string };
    owners.set(note.text, note.to);
  }
  for (const person of PEOPLE) {
    const seen = JSON.stringify(world.frames.get(person) ?? []);
    for (const [text, owner] of owners)
      if (owner !== person && seen.includes(text))
        return {
          invariant: 'ProjectionConfidential',
          detail: `${person} received a note sealed for ${owner}`,
        };
  }
  return null;
}

async function memoryMatchesStorage(
  world: AdversarialWorld
): Promise<Violation | null> {
  const probe = PEOPLE.find((person) => world.connected.has(person));
  if (probe === undefined || !world.canWrite(probe)) return null;
  const before = framesOf(world, probe).length;
  await world.sync(probe, 0);
  const welcome = framesOf(world, probe)
    .slice(before)
    .find((frame) => frame.kind === ROOM_WIRE_KIND.welcome) as
    | { lastSeq: number }
    | undefined;
  if (welcome === undefined) return null;
  const durable = await world.storage.getLastSeq(TOPIC);
  return welcome.lastSeq === durable
    ? null
    : {
        invariant: 'MemoryNeverAheadOfStorage',
        detail: `server tip ${String(welcome.lastSeq)} but storage tip ${String(durable)}`,
      };
}

const INJECTED_FAULTS = [
  'storage failed before commit',
  'storage reply lost after commit',
];

function unexpectedFailure(world: AdversarialWorld): Violation | null {
  const stray = world.errors.find(
    (message) => !INJECTED_FAULTS.some((fault) => message.includes(fault))
  );
  return stray === undefined
    ? null
    : { invariant: 'NoUnexpectedFailure', detail: stray };
}

export async function checkWorld(
  world: AdversarialWorld
): Promise<Violation | null> {
  const entries = await log(world);
  const ids = await committedIds(world, entries);
  return (
    unexpectedFailure(world) ??
    contiguous(entries) ??
    clientTimeNeverUsed(entries) ??
    eachSeqOnce(ids) ??
    authorityHeld(world, ids) ??
    (await hostileIdsAbsent(world)) ??
    (await acknowledgedDurable(world)) ??
    secretsStayPrivate(world, entries) ??
    (await memoryMatchesStorage(world))
  );
}
