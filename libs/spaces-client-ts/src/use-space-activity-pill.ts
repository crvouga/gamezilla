import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  type SpaceFeedItem,
  spaceFeedImportant,
} from '@libs/spaces-shared-ts/space-feed';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { SpaceActivityPill } from '@pkgs/space-ui-client-ts/space-types';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from 'solid-js';
import type { SpaceFeedLine } from './use-space-feed-words';
import { useSpaceRoomSelector } from './use-space-room-selector';

const SPACE_ACTIVITY_PILL_MS = 5_000;

export function spaceFeedItemIsMine(
  item: SpaceFeedItem,
  myId: string
): boolean {
  if (myId.length === 0) return false;
  const event = item.event;
  if (
    (event.kind === 'joined' ||
      event.kind === 'back' ||
      event.kind === 'left' ||
      event.kind === 'removed') &&
    event.personId === myId
  )
    return true;
  return item.actorId === myId;
}

export function newestToTell(
  items: readonly SpaceFeedItem[],
  seen: number,
  myId: string
): SpaceFeedItem | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item === undefined || item.seq <= seen) return null;
    if (spaceFeedImportant(item.event) && !spaceFeedItemIsMine(item, myId))
      return item;
  }
  return null;
}

export type ActivityReading = {
  readonly items: readonly SpaceFeedItem[];
  readonly synced: boolean;
  readonly me: string;
};

export function createActivityWatch(): (
  reading: ActivityReading
) => SpaceFeedItem | null {
  let seen: number | null = null;
  return ({ items, synced, me }) => {
    if (!synced) return null;
    const last = items.at(-1)?.seq ?? 0;
    if (seen === null) {
      seen = last;
      return null;
    }
    const next = newestToTell(items, seen, me);
    seen = Math.max(seen, last);
    return next;
  };
}

export function useSpaceActivityPill(input: {
  readonly items: Accessor<readonly SpaceFeedItem[]>;
  readonly describe: (item: SpaceFeedItem) => SpaceFeedLine;
}): Accessor<SpaceActivityPill | null> {
  const timers = useTimers();
  const cue = useUiCue();
  const myId = useMyId();
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const [told, setTold] = createSignal<SpaceFeedItem | null>(null);
  const watch = createActivityWatch();
  let folding: ReturnType<typeof timers.setTimeout> | null = null;
  const unfold = (): void => {
    if (folding !== null) timers.clearTimeout(folding);
    folding = null;
  };
  onCleanup(unfold);
  createEffect(
    () => ({ items: input.items(), synced: synced(), me: myId() }),
    (reading) => {
      const next = watch(reading);
      if (next === null) return;
      if (next.event.kind === 'ended') cue('space-left');
      unfold();
      setTold(next);
      folding = timers.setTimeout(() => {
        folding = null;
        setTold(null);
      }, SPACE_ACTIVITY_PILL_MS);
    }
  );
  return createMemo(() => {
    const item = told();
    if (item === null) return null;
    const words = input.describe(item);
    return { id: item.id, text: words.text, tone: words.pill };
  });
}
