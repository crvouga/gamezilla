import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import fc from 'fast-check';
import {
  type AdversarialWorld,
  HOSTILE_IDS,
  PAYLOAD_KINDS,
  type PayloadKind,
  PEOPLE,
  type Person,
  payloadOf,
} from './adversarial-world';
import type { CommitFault } from './faulty-room-storage';
import { required } from './required';

export type Action =
  | { readonly k: 'send'; person: Person; kind: PayloadKind; tag: number }
  | { readonly k: 'replay'; person: Person; pick: number; kind: PayloadKind }
  | { readonly k: 'hostile'; person: Person; which: number }
  | { readonly k: 'forge'; person: Person; as: Person }
  | { readonly k: 'sync'; person: Person; fromSeq: number }
  | { readonly k: 'connect'; person: Person }
  | { readonly k: 'disconnect'; person: Person }
  | { readonly k: 'restart' }
  | { readonly k: 'fault'; fault: CommitFault }
  | { readonly k: 'tick'; ms: number }
  | { readonly k: 'availability'; available: boolean }
  | { readonly k: 'register-reserved'; which: number };

const person = fc.constantFrom(...PEOPLE);
const kind = fc.constantFrom(...PAYLOAD_KINDS);

export const actionArbitrary: fc.Arbitrary<Action> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      k: fc.constant('send' as const),
      person,
      kind,
      tag: fc.nat(9),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      k: fc.constant('replay' as const),
      person,
      pick: fc.nat(50),
      kind,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant('hostile' as const),
      person,
      which: fc.nat(HOSTILE_IDS.length - 1),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      k: fc.constant('forge' as const),
      person,
      as: person,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant('sync' as const),
      person,
      fromSeq: fc.nat(20),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ k: fc.constant('connect' as const), person }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ k: fc.constant('disconnect' as const), person }),
  },
  { weight: 2, arbitrary: fc.constant({ k: 'restart' as const }) },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant('fault' as const),
      fault: fc.constantFrom('before' as const, 'after' as const),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant('tick' as const),
      ms: fc.integer({ min: 0, max: 90_000 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      k: fc.constant('availability' as const),
      available: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      k: fc.constant('register-reserved' as const),
      which: fc.nat(2),
    }),
  }
);

const RESERVED = ['room:scheduler', 'room:presence', ROOM_SERVICE_IDENTITY];

export function replayableIds(world: AdversarialWorld): readonly string[] {
  return [...world.submissions.keys()].filter(
    (id) => !HOSTILE_IDS.includes(id)
  );
}

type PeerKind =
  | 'send'
  | 'replay'
  | 'hostile'
  | 'forge'
  | 'sync'
  | 'connect'
  | 'disconnect';

type PeerAction = Extract<Action, { k: PeerKind }>;

const PEER_KINDS: readonly Action['k'][] = [
  'send',
  'replay',
  'hostile',
  'forge',
  'sync',
  'connect',
  'disconnect',
];

function isPeerAction(action: Action): action is PeerAction {
  return PEER_KINDS.includes(action.k);
}

function hostileIdAt(which: number): string {
  return required(
    HOSTILE_IDS[which % HOSTILE_IDS.length],
    'HOSTILE_IDS[action.which % HOSTILE_IDS.length]'
  );
}

function reservedIdAt(which: number): string {
  return required(
    RESERVED[which % RESERVED.length],
    'RESERVED[action.which % RESERVED.length]'
  );
}

async function replayCommand(
  world: AdversarialWorld,
  action: Extract<Action, { k: 'replay' }>
): Promise<void> {
  const ids = replayableIds(world);
  const id = ids[action.pick % Math.max(ids.length, 1)];
  if (id !== undefined)
    await world.send(action.person, id, payloadOf(action.kind, action.pick));
}

function registerReserved(
  world: AdversarialWorld,
  which: number
): string | null {
  const identity = reservedIdAt(which);
  try {
    world.server.attach({
      id: 'intruder',
      send: () => undefined,
      actor: { id: identity, clientId: 'x' },
      ...{ grants: [] },
    });
  } catch {
    return null;
  }
  return `reserved identity ${identity} registered`;
}

async function applyPeer(
  world: AdversarialWorld,
  action: PeerAction
): Promise<string | null> {
  switch (action.k) {
    case 'send':
      await world.send(
        action.person,
        world.freshId(),
        payloadOf(action.kind, action.tag)
      );
      return null;
    case 'replay':
      await replayCommand(world, action);
      return null;
    case 'hostile':
      await world.send(
        action.person,
        hostileIdAt(action.which),
        payloadOf('add', 0)
      );
      return null;
    case 'forge':
      return world.forgeIdentity(action.person, action.as)
        ? null
        : `${action.person} acted as ${action.as}`;
    case 'sync':
      await world.sync(action.person, action.fromSeq);
      return null;
    case 'connect':
      world.connect(action.person);
      return null;
    case 'disconnect':
      world.disconnect(action.person);
      return null;
  }
}

async function applyCluster(
  world: AdversarialWorld,
  action: Exclude<Action, PeerAction>
): Promise<string | null> {
  switch (action.k) {
    case 'restart':
      await world.restart();
      return null;
    case 'fault':
      world.storage.armCommitFault(action.fault);
      return null;
    case 'tick':
      await world.advance(action.ms);
      return null;
    case 'availability':
      await world.setAvailability(action.available);
      return null;
    case 'register-reserved':
      return registerReserved(world, action.which);
  }
}

export async function apply(
  world: AdversarialWorld,
  action: Action
): Promise<string | null> {
  return isPeerAction(action)
    ? applyPeer(world, action)
    : applyCluster(world, action);
}
