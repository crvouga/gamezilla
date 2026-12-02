import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import {
  createSpace,
  joinSpace,
  setSpaceNote,
} from '@pkgs/sync-engine-harness-ts/membership-mutations';
import { SPACE_MEMBERSHIP_SESSION } from '@pkgs/sync-engine-harness-ts/membership-query';
import { hasTopic, liveNote } from '@pkgs/sync-engine-harness-ts/reads';
import {
  addClient,
  mutate,
} from '@pkgs/sync-engine-harness-ts/regression-actions';
import { netSet } from '@pkgs/sync-engine-harness-ts/regression-random-faults-actions';
import type { SyncHarness } from '@pkgs/sync-engine-harness-ts/scenario-system';
import {
  clock,
  subscribedTopics,
} from '@pkgs/sync-engine-harness-ts/sync-observations';
import { roomTopic } from '@pkgs/sync-engine-harness-ts/topics';

const SLOW = {
  latencyMeanMs: 60,
  latencyJitterMs: 40,
  dropProbability: 0,
  packetReplayProbability: 0,
  reorderWindow: 0,
  partitionProbability: 0,
  healProbability: 0,
} as const;

const PEOPLE = ['alice', 'bob', 'carol'] as const;
const SPACE = 'trip';
const NOTE_COUNT = 100;
const POLL_MS = 5;
const GIVE_UP_MS = 2_000;
// Enough polls to reach the give-up time even when every poll lands exactly.
const GIVE_UP_POLLS = GIVE_UP_MS / POLL_MS;
const SETTLE_MS = 15_000;

export type Arrival = {
  readonly writtenAtMs: number;
  readonly tookMs: number;
};

async function inSpace(s: Run<SyncHarness>, person: string): Promise<void> {
  await s.until((h) => subscribedTopics(h, person), {
    maxMs: SETTLE_MS,
    pred: hasTopic(roomTopic(SPACE)),
  });
}

async function shareSpace(s: Run<SyncHarness>): Promise<void> {
  for (const person of PEOPLE) {
    await s.apply(addClient, {
      id: person,
      actorId: person,
      sessionQuery: SPACE_MEMBERSHIP_SESSION,
    });
  }
  const [host, ...guests] = PEOPLE;
  await s.apply(mutate, host, createSpace, { id: SPACE, title: SPACE });
  await inSpace(s, host);
  for (const guest of guests) {
    await s.apply(mutate, guest, joinSpace, { spaceId: SPACE });
    await inSpace(s, guest);
  }
  for (const person of PEOPLE) {
    await s.apply(netSet, person, 'live', SLOW);
    await s.apply(netSet, person, 'sync', SLOW);
  }
}

async function arrivalTimes(
  s: Run<SyncHarness>,
  note: { readonly id: string; readonly writtenAtMs: number },
  others: readonly string[]
): Promise<readonly number[]> {
  const took = new Map<string, number>();
  for (let poll = 0; poll <= GIVE_UP_POLLS; poll += 1) {
    const elapsed = (await s.read(clock)) - note.writtenAtMs;
    for (const other of others) {
      if (took.has(other)) continue;
      if ((await s.read(liveNote, other, note.id)) !== null) {
        took.set(other, elapsed);
      }
    }
    if (took.size === others.length || elapsed >= GIVE_UP_MS) break;
    await s.advanceTime(POLL_MS);
  }
  return others.map((other) => took.get(other) ?? GIVE_UP_MS);
}

async function writeInTurn(
  s: Run<SyncHarness>,
  index: number
): Promise<readonly Arrival[]> {
  const writer = PEOPLE[index % PEOPLE.length] ?? PEOPLE[0];
  const id = `note-${String(index)}`;
  const writtenAtMs = await s.read(clock);
  await s.apply(mutate, writer, setSpaceNote, {
    id,
    spaceId: SPACE,
    title: id,
    body: id,
  });
  const others = PEOPLE.filter((person) => person !== writer);
  const times = await arrivalTimes(s, { id, writtenAtMs }, others);
  return times.map((tookMs) => ({ writtenAtMs, tookMs }));
}

export async function noteArrivals(
  open: () => Promise<Run<SyncHarness>>
): Promise<{ readonly arrivals: readonly Arrival[]; readonly endMs: number }> {
  await using s = await open();
  await shareSpace(s);
  const arrivals: Arrival[] = [];
  for (let i = 0; i < NOTE_COUNT; i += 1) {
    arrivals.push(...(await writeInTurn(s, i)));
  }
  return { arrivals, endMs: await s.read(clock) };
}
