import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import {
  isPresentSpaceClient,
  spaceDeviceClientId,
} from '@libs/spaces-device-shared-ts/space-presence-client-id';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import {
  memberIsIdle,
  SpaceQuietRoomAttr,
} from '@libs/spaces-shared-ts/space-quiet';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { RoomActor, RoomState } from '@pkgs/room-root-shared-ts/types';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';

import { useSpaceOpenRoomEntries } from './space-open-rooms-store';
import { SpaceProbe } from './space-probe';

type HostRow = { readonly id: string; readonly host_member_id: string | null };

function listed(ids: ReadonlySet<string>): string {
  return [...ids].sort().join('\n');
}

function hostPresent(
  hostId: string | null,
  grouped: ReadonlyMap<string, readonly string[]>
): boolean {
  if (hostId === null) return false;
  return (grouped.get(hostId) ?? []).some(isPresentSpaceClient);
}

function peopleIn(
  roster: readonly RoomActor[],
  seats: Readonly<Record<string, unknown>>,
  hostId: string | null
): Map<string, string[]> {
  const byPerson = new Map<string, string[]>();
  for (const actor of roster) {
    if (actor.id !== hostId && !Object.hasOwn(seats, actor.id)) continue;
    const clients = byPerson.get(actor.id) ?? [];
    clients.push(actor.clientId);
    byPerson.set(actor.id, clients);
  }
  return byPerson;
}

function collectSpacePeople(args: {
  readonly state: RoomState;
  readonly connected: boolean;
  readonly roster: readonly RoomActor[];
  readonly hostId: string | null;
  readonly viewerId: string | null;
  readonly people: Set<string>;
  readonly idle: Set<string>;
}): void {
  if (!args.connected) {
    if (args.hostId !== null && args.hostId === args.viewerId)
      args.people.add(args.hostId);
    return;
  }
  const grouped = peopleIn(
    args.roster,
    SpaceMembersRoomAttr.seats.from(args.state),
    args.hostId
  );
  if (!hostPresent(args.hostId, grouped)) return;
  const quiet = SpaceQuietRoomAttr.quiet.from(args.state);
  for (const [person, clients] of grouped) {
    if (!clients.some(isPresentSpaceClient)) continue;
    args.people.add(person);
    if (memberIsIdle(quiet, clients)) args.idle.add(person);
  }
}

function useRoomRevision(entries: ReturnType<typeof useSpaceOpenRoomEntries>) {
  const [revision, setRevision] = createSignal(0);

  const bump = (): void => {
    setRevision((n) => n + 1);
  };
  createEffect(
    () => [...entries().values()],
    (open) => {
      const stops = open.flatMap(({ room }) => [
        room.state.watch(bump),
        room.roster.watch(bump),
        room.status.watch(bump),
      ]);
      return () => {
        for (const stop of stops) stop();
      };
    }
  );

  return revision;
}

function useSpacePresenceReadings() {
  const myId = useMyId();
  const entries = useSpaceOpenRoomEntries();
  const hosts = createQuery(
    () =>
      sql<HostRow>`
      SELECT id, host_member_id FROM spaces
      WHERE (stopped_at IS NULL AND ended_at IS NULL) AND deleted_at IS NULL
    `
  );
  const revision = useRoomRevision(entries);

  const reading = createMemo(() => {
    revision();
    if (hosts.isLoading()) return null;
    const hostOf = new Map(
      hosts.rows().map((row) => [row.id, row.host_member_id])
    );
    const people = new Set<string>();
    const idle = new Set<string>();
    const controls: { spaceId: string; clientId: string; token: string }[] = [];
    for (const [spaceId, entry] of entries()) {
      const control = SpaceDeviceControlAttr.controls.from(
        entry.room.state.read()
      )[myId()];
      if (control !== undefined)
        controls.push({
          spaceId,
          clientId: spaceDeviceClientId(entry.clientId),
          token: control.token,
        });
      collectSpacePeople({
        state: entry.room.state.read(),
        connected: entry.room.status.read().isConnected,
        roster: entry.room.roster.read(),
        hostId: hostOf.get(spaceId) ?? null,
        viewerId: myId(),
        people,
        idle,
      });
    }
    return {
      people: listed(people),
      idle: listed(idle),
      controls: JSON.stringify(controls),
    };
  });

  return reading;
}

/** People and idle marks for every space this device still has open. */
export function SpacePresenceProbes(): JSX.Element {
  const reading = useSpacePresenceReadings();
  return (
    <Show when={reading()}>
      {(read) => (
        <>
          <SpaceProbe testId={Handles.spacePresencePeople}>
            {read().people}
          </SpaceProbe>
          <SpaceProbe testId={Handles.spacePresenceIdle}>
            {read().idle}
          </SpaceProbe>
          <SpaceProbe testId="space-device-control-proofs">
            {read().controls}
          </SpaceProbe>
        </>
      )}
    </Show>
  );
}
