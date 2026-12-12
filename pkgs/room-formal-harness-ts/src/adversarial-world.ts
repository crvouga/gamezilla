import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import {
  AddOne,
  ClaimRoom,
  gameRoomModule,
  Move,
  StartMatch,
  TakeOne,
  TurnAway,
} from '@pkgs/room-root-harness-ts/game-room';
import { SealNote } from '@pkgs/room-root-harness-ts/game-room-notes';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { FaultyRoomStorage } from './faulty-room-storage';
import { required } from './required';

export const PEOPLE = ['host', 'alice', 'bob', 'eve'] as const;
export type Person = (typeof PEOPLE)[number];

export const TOPIC = 'room:adversarial';
export const CLIENT_CLOCK_MARKER = 7_000_000_000;
export const HOSTILE_IDS = [
  'availability:1:1',
  'presence:1:1',
  'space-restrictions:x',
  'room:scheduler',
  'a b',
  'x'.repeat(400),
] as const;

const module = {
  ...gameRoomModule,
  connections: {
    ...gameRoomModule.connections,
    view: (grants: readonly string[]) =>
      grants.includes('lead')
        ? ({ mode: 'authority' } as const)
        : ({ mode: 'dependent', reason: 'the host is away' } as const),
  },
};

export type Submission = {
  readonly people: Set<Person>;
  writable: boolean;
};

export type PayloadKind =
  | 'add'
  | 'take'
  | 'claim'
  | 'turn-away'
  | 'note'
  | 'start'
  | 'move';

export const PAYLOAD_KINDS: readonly PayloadKind[] = [
  'add',
  'take',
  'claim',
  'turn-away',
  'note',
  'start',
  'move',
];

export function payloadOf(kind: PayloadKind, tag: number): Message {
  switch (kind) {
    case 'add':
      return AddOne({});
    case 'take':
      return TakeOne({});
    case 'claim':
      return ClaimRoom({});
    case 'turn-away':
      return TurnAway({
        person: required(
          PEOPLE[tag % PEOPLE.length],
          'PEOPLE[tag % PEOPLE.length]'
        ),
      });
    case 'note':
      return SealNote({
        to: required(
          PEOPLE[tag % PEOPLE.length],
          'PEOPLE[tag % PEOPLE.length]'
        ),
        text: `secret-${String(tag)}`,
      });
    case 'start':
      return StartMatch({ whiteMs: 60_000, blackMs: 60_000 });
    case 'move':
      return Move({});
  }
}

export class AdversarialWorld {
  readonly time = createHarnessClock({ startMs: 1_000_000 });
  private disposeSchedule: () => void = () => undefined;
  private wakes: Promise<void>[] = [];
  private wakeCounter = 0;
  storage = new FaultyRoomStorage();
  private currentServer:
    | RoomServer<RoomState, Message, Message, string>
    | undefined;
  readonly frames = new Map<Person, unknown[]>();
  readonly connected = new Set<Person>();
  readonly submissions = new Map<string, Submission>();
  readonly errors: string[] = [];
  private freshCounter = 0;

  static async open(): Promise<AdversarialWorld> {
    const world = new AdversarialWorld();
    await world.restart();
    return world;
  }

  get server(): RoomServer<RoomState, Message, Message, string> {
    return required(
      this.currentServer,
      'the room server (open the world first)'
    );
  }

  freshId(): string {
    this.freshCounter += 1;
    return `cmd-${String(this.freshCounter)}`;
  }

  async restart(): Promise<void> {
    this.currentServer?.dispose();
    this.disposeSchedule();
    const schedule = createTimerScheduleStack({
      clock: this.time.clock,
      timers: this.time.timers,
      createId: () => `wake-${String((this.wakeCounter += 1))}`,
      topic: TOPIC,
      enqueueWake: (work) => {
        this.wakes.push(work().catch((error: unknown) => this.record(error)));
      },
    });
    this.disposeSchedule = schedule.dispose;
    this.currentServer = new RoomServer({
      topic: TOPIC,
      module,
      storage: this.storage,
      clock: this.time.clock,
      timers: this.time.timers,
      effectHandlers: [schedule.handler],
    });
    schedule.bindInject((command) => this.server.injectCommand(command));
    await this.guard(() => this.server.hydrateFromStorage());
    for (const person of this.connected) this.register(person);
  }

  private register(person: Person): void {
    this.server.registerConnection(
      person,
      (frame) => {
        const list = this.frames.get(person) ?? [];
        list.push(structuredClone(frame));
        this.frames.set(person, list);
      },
      { id: person, clientId: person },
      { grants: person === 'host' ? ['lead'] : [] }
    );
  }

  connect(person: Person): void {
    if (this.connected.has(person)) return;
    this.connected.add(person);
    this.register(person);
  }

  disconnect(person: Person): void {
    if (!this.connected.delete(person)) return;
    this.server.unregisterConnection(person);
  }

  canWrite(person: Person): boolean {
    return (
      this.connected.has(person) &&
      (person === 'host' || this.connected.has('host'))
    );
  }

  async send(person: Person, id: string, payload: unknown): Promise<void> {
    if (!this.connected.has(person)) return;
    const known = this.submissions.get(id) ?? {
      people: new Set<Person>(),
      writable: false,
    };
    known.people.add(person);
    known.writable ||= this.canWrite(person);
    this.submissions.set(id, known);
    await this.guard(() =>
      this.server.handleClientMessage(person, person, {
        v: WIRE_VERSION,
        kind: ROOM_WIRE_KIND.command,
        id,
        ts: CLIENT_CLOCK_MARKER + this.submissions.size,
        payload,
      })
    );
  }

  async sync(person: Person, fromSeq: number): Promise<void> {
    if (!this.connected.has(person)) return;
    await this.guard(() =>
      this.server.handleClientMessage(person, person, {
        v: WIRE_VERSION,
        kind: ROOM_WIRE_KIND.sync,
        fromSeq,
      })
    );
  }

  async setAvailability(available: boolean): Promise<void> {
    await this.guard(() => this.server.setAvailability(available));
  }

  private record(error: unknown): void {
    this.errors.push(error instanceof Error ? error.message : String(error));
  }

  async guard(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.record(error);
    }
  }

  async advance(ms: number): Promise<void> {
    this.time.clock.advance(ms);
    const pending = this.wakes;
    this.wakes = [];
    await Promise.all(pending);
    await this.guard(() => this.server.setAvailability(true));
  }

  forgeIdentity(person: Person, as: Person): boolean {
    if (!this.connected.has(person) || person === as) return true;
    try {
      void this.server.handleClientMessage(person, as, {
        v: WIRE_VERSION,
        kind: ROOM_WIRE_KIND.command,
        id: this.freshId(),
        ts: 1,
        payload: AddOne({}),
      });
    } catch {
      return true;
    }
    return false;
  }
}
