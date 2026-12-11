import type { MatchmakingHarnessBackend } from '@pkgs/matchmaking-root-harness-ts/api';
import fc from 'fast-check';
import {
  BLOCKED,
  compatible,
  joinInput,
  type Lobby,
  openLobby,
  PEOPLE,
  type Person,
} from './lobby';
import { matchedRows, truthy, waitingRows } from './lobby-rows';

export type Op =
  | { readonly kind: 'join'; readonly person: Person; readonly replica: number }
  | {
      readonly kind: 'leave';
      readonly person: Person;
      readonly replica: number;
    }
  | { readonly kind: 'tick'; readonly replica: number }
  | { readonly kind: 'away'; readonly person: Person }
  | { readonly kind: 'back'; readonly person: Person };

export const REPLICAS = 3;

const person = fc.constantFrom(...PEOPLE);
const replica = fc.integer({ min: 0, max: REPLICAS - 1 });

export const opArb: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('join' as const),
      person,
      replica,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('leave' as const),
      person,
      replica,
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('tick' as const), replica }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ kind: fc.constant('away' as const), person }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ kind: fc.constant('back' as const), person }),
  }
);

export const scheduleArb: fc.Arbitrary<readonly (readonly Op[])[]> = fc.array(
  fc.array(opArb, { minLength: 1, maxLength: 3 }),
  { minLength: 1, maxLength: 8 }
);

type Model = {
  readonly searchOf: Map<Person, string>;
  readonly left: Set<string>;
  nextRequest: number;
};

export type Violation = { readonly property: string; readonly detail: unknown };

function replicaAt(lobby: Lobby, at: number) {
  const found = lobby.replicas[at % lobby.replicas.length];
  if (found === undefined) throw new Error('no replica');
  return found;
}

async function apply(lobby: Lobby, model: Model, op: Op): Promise<void> {
  if (op.kind === 'tick') {
    await replicaAt(lobby, op.replica).tick();
    return;
  }
  if (op.kind === 'away' || op.kind === 'back') {
    await replicaAt(lobby, 0).setAvailable(op.person, op.kind === 'back');
    return;
  }
  model.nextRequest += 1;
  const requestId = `r${String(model.nextRequest)}`;
  if (op.kind === 'join') {
    const result = await replicaAt(lobby, op.replica).join(
      joinInput(op.person, requestId)
    );
    if (result.participantId !== null)
      model.searchOf.set(op.person, result.participantId);
    return;
  }
  const participantId = model.searchOf.get(op.person);
  if (participantId === undefined) return;
  const left = await replicaAt(lobby, op.replica).leave({
    ownerId: op.person,
    participantId,
    requestId,
  });
  if (left.removed) model.left.add(participantId);
}

function asPerson(owner: string): Person {
  const found = PEOPLE.find((p) => p === owner);
  if (found === undefined) throw new Error(`unknown owner ${owner}`);
  return found;
}

function pairViolations(
  matched: readonly { readonly match_id: string; readonly owner_id: string }[]
): Violation[] {
  const out: Violation[] = [];
  const byMatch = new Map<string, string[]>();
  for (const row of matched)
    byMatch.set(row.match_id, [
      ...(byMatch.get(row.match_id) ?? []),
      row.owner_id,
    ]);
  for (const [matchId, owners] of byMatch) {
    const [a, b] = owners;
    if (owners.length !== 2 || a === undefined || b === undefined) {
      out.push({ property: 'MatchHasTwoPeople', detail: { matchId, owners } });
      continue;
    }
    if (!compatible(asPerson(a), asPerson(b)))
      out.push({ property: 'MatchesCompatible', detail: { matchId, owners } });
  }
  return out;
}

export async function violations(
  lobby: Lobby,
  model: Model
): Promise<Violation[]> {
  const matched = await matchedRows(lobby.store);
  const waiting = await waitingRows(lobby.store);
  const out = pairViolations(matched);
  const live = new Set(waiting.filter((w) => truthy(w.live)).map((w) => w.id));
  for (const row of matched) {
    if (live.has(row.id))
      out.push({ property: 'MatchAtomic', detail: { participant: row.id } });
    if (model.left.has(row.id))
      out.push({
        property: 'LeftNeverMatched',
        detail: { participant: row.id },
      });
  }
  return out;
}

export async function quiescentViolations(lobby: Lobby): Promise<Violation[]> {
  for (let pass = 0; pass < 4; pass += 1) {
    const result = await replicaAt(lobby, pass).tick();
    if (result.matches === 0) break;
  }
  const waiting = (await waitingRows(lobby.store)).filter(
    (w) => truthy(w.live) && truthy(w.current) && truthy(w.available)
  );
  const out: Violation[] = [];
  for (const a of waiting)
    for (const b of waiting)
      if (a.id < b.id && compatible(asPerson(a.owner_id), asPerson(b.owner_id)))
        out.push({
          property: 'CompatibleEventuallyMatched',
          detail: { waiting: [a.owner_id, b.owner_id] },
        });
  return out;
}

export async function runSchedule(
  backend: MatchmakingHarnessBackend,
  schedule: readonly (readonly Op[])[]
): Promise<Violation[]> {
  const lobby = await openLobby(backend, { replicas: REPLICAS });
  try {
    await replicaAt(lobby, 0).setRestriction(BLOCKED[0], BLOCKED[1], true);
    const model: Model = {
      searchOf: new Map(),
      left: new Set(),
      nextRequest: 0,
    };
    for (const batch of schedule) {
      await Promise.all(batch.map((op) => apply(lobby, model, op)));
      const found = await violations(lobby, model);
      if (found.length > 0) return found;
    }
    return [
      ...(await violations(lobby, model)),
      ...(await quiescentViolations(lobby)),
    ];
  } finally {
    await lobby.close();
  }
}
