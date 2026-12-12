import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  idleMemberIds,
  nextIdleChangeAt,
  SpaceActivityAttr,
} from '@libs/spaces-shared-ts/space-activity';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createTimedValue } from '@pkgs/clock-client-ts/solid';
import {createRoomStatus} from '@pkgs/room-root-client-ts/room-signals';
import {
  createRoomRoster,
  createRoomSnapshot,
} from '@pkgs/room-root-client-ts/room-signals';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';
import { type PresencePerson, presencePeople } from './presence-people';
import { useSpaceOpenRoomEntry } from './space-open-rooms-store';
import { useOwnSpaceActivity } from './use-own-space-activity';

export type OpenSpacePeople = {
  readonly people: Accessor<readonly PresencePerson[]>;
  readonly live: Accessor<boolean>;
  readonly selectedGameId: Accessor<string | null>;
  readonly isLoading: Accessor<boolean>;
};

export type OpenSpacePresence = OpenSpacePeople & {
  readonly idle: Accessor<ReadonlySet<string>>;
  readonly ownActivity: Accessor<string>;
  readonly ownIdle: Accessor<boolean>;
};

function useOpenSpaceRoom(spaceId: Accessor<string>) {
  const entry = useSpaceOpenRoomEntry(spaceId);
  const room = () => entry()?.room ?? null;
  const roster = createRoomRoster(room);
  const status = createRoomStatus(room);const snapshot = createRoomSnapshot(room);
  const myId = useMyId();
  const engine = useSyncEngine();
  const host = createQuery(
    () => sql<{ readonly host_member_id: string | null }>`
      SELECT host_member_id FROM spaces
      WHERE id = ${spaceId()} AND deleted_at IS NULL
      LIMIT 1
    `
  );
  const online = (): boolean => engine.status().online;
  const live = createMemo(
    () =>
      status().isConnected &&
      status().isSynced &&
      online()
  );
  const hostId = createMemo(() =>
    host.isLoading() ? null : (host.rows()[0]?.host_member_id ?? null)
  );
  const people = createMemo(() =>
    presencePeople({
      roster: roster(),
      hostId: hostId(),
      seated: new Set(Object.keys(SpaceMembersRoomAttr.seats.from(snapshot()))),
      connected: live(),
      selfId: myId(),
      selfClientId: entry()?.clientId ?? null,
    })
  );
  return {
    entry,
    roster,
    snapshot,
    live,
    people,
    online,
    isLoading: host.isLoading,
  };
}

const SELECTED_GAME_KEY = 'games/selected';

function readSelectedGameId(state: object): string | null {
  const value: unknown = Object.getOwnPropertyDescriptor(
    state,
    SELECTED_GAME_KEY
  )?.value;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function useOpenSpacePeople(spaceId: Accessor<string>): OpenSpacePeople {
  const { people, snapshot, live, isLoading } = useOpenSpaceRoom(spaceId);
  const selectedGameId = createMemo(() => readSelectedGameId(snapshot()));
  return { people, live, selectedGameId, isLoading };
}

export function useOpenSpacePresence(
  spaceId: Accessor<string>
): OpenSpacePresence {
  const { entry, roster, snapshot, live, people, online, isLoading } =
    useOpenSpaceRoom(spaceId);
  const myId = useMyId();
  const activity = createMemo(() =>
    SpaceActivityAttr.activity.from(snapshot())
  );
  const own = useOwnSpaceActivity(() => entry()?.clientId, activity, online);
  const observedActivity = createMemo(() => {
    const id = entry()?.clientId;
    const at = own.at();
    return id === undefined || at === undefined
      ? activity()
      : { ...activity(), [id]: at };
  });
  const idle = createTimedValue(
    (nowMs) =>
      idleMemberIds({
        roster: roster(),
        activity: observedActivity(),
        connected: live(),
        nowMs,
      }),
    (_value, nowMs) =>
      nextIdleChangeAt({
        roster: roster(),
        activity: observedActivity(),
        connected: live(),
        nowMs,
      })
  );
  const ownActivity = () => (own.at() === undefined ? '' : String(own.at()));
  const ownIdle = () =>
    roster().some((actor) => actor.id === myId())
      ? idle().has(myId())
      : own.idle();
  const selectedGameId = createMemo(() => readSelectedGameId(snapshot()));
  return {
    people,
    live,
    selectedGameId,
    isLoading,
    idle,
    ownActivity,
    ownIdle,
  };
}
