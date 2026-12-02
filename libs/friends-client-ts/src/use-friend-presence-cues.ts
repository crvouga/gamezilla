import type { Friend } from '@libs/friends-shared-ts/friends-types';
import type { FriendLiveSpace } from '@libs/spaces-client-ts/use-friend-live-space';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import {
  emitCue,
  type UiCueChoice,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import { type Accessor, createEffect, createMemo } from 'solid-js';
import {
  type FriendPresence,
  friendPresence,
  type PresenceChange,
  type PresenceReading,
  watchFriendPresence,
} from './watch-friend-presence';

const CUE_OF: Readonly<Record<NonNullable<PresenceChange>, UiCueChoice>> = {
  online: 'friend-online',
  offline: 'friend-offline',
};

export function useFriendPresenceCues(input: {
  readonly connected: Accessor<boolean>;
  readonly presence: Accessor<FriendPresence | undefined>;
}): void {
  const cue = useUiCue();
  let known: FriendPresence | undefined;
  createEffect(
    (): PresenceReading => ({
      connected: input.connected(),
      presence: input.presence(),
    }),
    (reading) => {
      const watch = watchFriendPresence(known, reading);
      known = watch.known;
      emitCue(cue, watch.change === null ? 'none' : CUE_OF[watch.change]);
    }
  );
}

export function useFriendsListPresenceCues(input: {
  readonly friends: Accessor<readonly Friend[]>;
  readonly live: Accessor<ReadonlyMap<string, FriendLiveSpace>>;
  readonly isLoading: Accessor<boolean>;
}): void {
  const { status } = useSyncEngine();
  const presence = createMemo(() =>
    input.isLoading()
      ? undefined
      : friendPresence(
          input.friends().map((friend) => friend.userId),
          new Set(input.live().keys())
        )
  );
  useFriendPresenceCues({
    connected: () => status().connection === 'connected' && status().hasSynced,
    presence,
  });
}
