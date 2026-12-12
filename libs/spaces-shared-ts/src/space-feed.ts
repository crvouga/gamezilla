import type { LogEntry } from '@pkgs/room-root-shared-ts/types';
import { GameSelected } from './games';
import {
  MemberJoined,
  MemberLeft,
  SpaceEnded,
  SpaceRenamed,
} from './space-log-messages';
import {
  SpaceAwayChanged,
  type SpaceAwayMap,
  SpaceSeatJoined,
  SpaceSeatLeft,
} from './space-members-messages';

export type SpaceFeedEvent =
  | { readonly kind: 'joined'; readonly personId: string }
  | { readonly kind: 'left'; readonly personId: string }
  | {
      readonly kind: 'removed';
      readonly personId: string;
      readonly byId: string;
    }
  | { readonly kind: 'away'; readonly personId: string }
  | { readonly kind: 'back'; readonly personId: string }
  | { readonly kind: 'renamed'; readonly title: string }
  | { readonly kind: 'ended' }
  | { readonly kind: 'game-chosen'; readonly game: string | null }
  | {
      readonly kind: 'game-created';
      readonly personId: string;
      readonly bot: boolean;
    }
  | {
      readonly kind: 'game-invited';
      readonly personId: string;
      readonly byId: string | null;
    }
  | { readonly kind: 'game-seated'; readonly personId: string }
  | {
      readonly kind: 'game-ready';
      readonly personId: string;
      readonly ready: boolean;
    }
  | { readonly kind: 'game-started' }
  | {
      readonly kind: 'game-move';
      readonly personId: string | null;
      readonly move: string;
      readonly moves: number;
    }
  | { readonly kind: 'game-draw-offered'; readonly personId: string }
  | {
      readonly kind: 'game-ended';
      readonly winnerIds: readonly string[];
      readonly draw: boolean;
      readonly reason: string;
    }
  | { readonly kind: 'game-cancelled' };

export type SpaceFeedKind = SpaceFeedEvent['kind'];

export type SpaceFeedItem = {
  readonly id: string;
  readonly seq: number;
  readonly at: number | null;
  readonly actorId: string | null;
  readonly event: SpaceFeedEvent;
};

const IMPORTANT: ReadonlySet<SpaceFeedKind> = new Set<SpaceFeedKind>([
  'joined',
  'left',
  'removed',
  'back',
  'game-chosen',
  'ended',
  'game-started',
  'game-ended',
  'game-cancelled',
]);

export function spaceFeedImportant(event: SpaceFeedEvent): boolean {
  return IMPORTANT.has(event.kind);
}

const PEOPLE: ReadonlySet<SpaceFeedKind> = new Set<SpaceFeedKind>([
  'joined',
  'left',
  'removed',
  'away',
  'back',
  'renamed',
  'ended',
]);

export function spaceFeedAboutPeople(event: SpaceFeedEvent): boolean {
  return PEOPLE.has(event.kind);
}

export type SpaceFeedStep = (entry: LogEntry) => readonly SpaceFeedEvent[];
export type SpaceFeedProjector = () => SpaceFeedStep;

function awayChanges(
  before: SpaceAwayMap,
  after: SpaceAwayMap
): readonly SpaceFeedEvent[] {
  const events: SpaceFeedEvent[] = [];
  for (const personId of Object.keys(after).sort())
    if (!Object.hasOwn(before, personId))
      events.push({ kind: 'away', personId });
  for (const personId of Object.keys(before).sort())
    if (!Object.hasOwn(after, personId))
      events.push({ kind: 'back', personId });
  return events;
}

type Telling = (entry: LogEntry) => readonly SpaceFeedEvent[] | null;

function comings(): Telling {
  const present = new Set<string>();
  return ({ event }) => {
    if (SpaceSeatJoined.is(event) || MemberJoined.is(event)) {
      const personId = event.payload.memberId;
      if (present.has(personId)) return [];
      present.add(personId);
      return [{ kind: 'joined', personId }];
    }
    if (!MemberLeft.is(event)) return null;
    const personId = event.payload.memberId;
    present.delete(personId);
    const by = event.payload.by;
    return [
      by === undefined || by === personId
        ? { kind: 'left', personId }
        : { kind: 'removed', personId, byId: by },
    ];
  };
}

function steppingOut(): Telling {
  let away: SpaceAwayMap = {};
  return ({ event }) => {
    if (SpaceSeatLeft.is(event)) {
      const remaining = { ...away };
      delete remaining[event.payload.memberId];
      away = remaining;
      return [];
    }
    if (!SpaceAwayChanged.is(event)) return null;
    const events = awayChanges(away, event.payload.away);
    away = event.payload.away;
    return events;
  };
}

function changes(): Telling {
  return ({ event }) => {
    if (SpaceRenamed.is(event))
      return [{ kind: 'renamed', title: event.payload.title }];
    if (SpaceEnded.is(event)) return [{ kind: 'ended' }];
    if (GameSelected.is(event))
      return [{ kind: 'game-chosen', game: event.payload.game }];
    return null;
  };
}

export const spaceFeedProjector: SpaceFeedProjector = () => {
  const tellings = [comings(), steppingOut(), changes()];
  return (entry) => {
    for (const telling of tellings) {
      const told = telling(entry);
      if (told !== null) return told;
    }
    return [];
  };
};

export type SpaceFeed = (
  entries: readonly LogEntry[]
) => readonly SpaceFeedItem[];

export function createSpaceFeed(
  projectors: readonly SpaceFeedProjector[] = []
): SpaceFeed {
  const make = (): readonly SpaceFeedStep[] =>
    [spaceFeedProjector, ...projectors].map((projector) => projector());
  let steps = make();
  let read = 0;
  let lastSeq = -1;
  let items: readonly SpaceFeedItem[] = [];
  const reset = (): void => {
    steps = make();
    read = 0;
    lastSeq = -1;
    items = [];
  };
  return (entries) => {
    if (
      read > entries.length ||
      (read > 0 && entries[read - 1]?.seq !== lastSeq)
    )
      reset();
    if (read === entries.length) return items;
    const added: SpaceFeedItem[] = [];
    for (const entry of entries.slice(read)) {
      let index = 0;
      for (const step of steps)
        for (const event of step(entry)) {
          added.push({
            id: `${entry.seq}:${index}`,
            seq: entry.seq,
            at: entry.ts ?? null,
            actorId: entry.actor?.id ?? null,
            event,
          });
          index += 1;
        }
      lastSeq = entry.seq;
    }
    read = entries.length;
    items = [...items, ...added];
    return items;
  };
}

export function spaceFeedPeople(item: SpaceFeedItem): readonly string[] {
  const { event } = item;
  const named = [
    item.actorId,
    'personId' in event ? event.personId : null,
    'byId' in event ? event.byId : null,
    ...('winnerIds' in event ? event.winnerIds : []),
  ];
  return named.filter((id): id is string => id !== null);
}
