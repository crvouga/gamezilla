import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { LogEntry, RoomEvent, RoomModule } from './types';

export const RoomEventWithheld = createMessageNamespace('room-private')(
  'withheld',
  (value): value is Record<string, never> =>
    isPlainRecord(value) && Object.keys(value).length === 0
);

export type RoomEventWithheldMessage = ReturnType<typeof RoomEventWithheld>;

const WITHHELD: RoomEventWithheldMessage = RoomEventWithheld({});

export type RoomAudience<E extends RoomEvent> = {
  readonly audience?: RoomModule<never, never, E>['commands']['audience'];
};

type VisibleEntry<E extends RoomEvent> = LogEntry<E | RoomEventWithheldMessage>;

export function privateEntryView<E extends RoomEvent>(
  commands: RoomAudience<E>,
  entries: readonly LogEntry<E>[]
): ((viewer: string) => readonly VisibleEntry<E>[]) | null {
  if (commands.audience === undefined) return null;
  let restrictions:
    | {
        index: number;
        audience: readonly string[];
        withheld: LogEntry<RoomEventWithheldMessage>;
      }[]
    | undefined;
  for (const [index, entry] of entries.entries()) {
    const audience = commands.audience(entry.event);
    if (audience === null) continue;
    (restrictions ??= []).push({
      index,
      audience,
      withheld: { ...entry, event: WITHHELD },
    });
  }
  if (restrictions === undefined) return null;
  const restricted = restrictions;
  return (viewer) => {
    let visible: VisibleEntry<E>[] | undefined;
    for (const { index, audience, withheld } of restricted) {
      if (!audience.includes(viewer))
        (visible ??= [...entries])[index] = withheld;
    }
    return visible ?? entries;
  };
}

export function entriesFor<E extends RoomEvent>(
  commands: RoomAudience<E>,
  entries: readonly LogEntry<E>[],
  viewer: string
): readonly VisibleEntry<E>[] {
  return privateEntryView(commands, entries)?.(viewer) ?? entries;
}
