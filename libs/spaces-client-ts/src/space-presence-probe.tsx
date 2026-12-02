import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { SpacePresenceMarkers } from './space-presence-markers';
import { useOpenSpacePresence } from './use-open-space-presence';
import { useOpenSpaceSessionIds } from './use-open-space-session-ids';
import { useSpacePersonCues } from './use-space-person-cues';

/** Who this device's open spaces count, including while the app is closed. */
export function SpacePresenceProbe(): JSX.Element {
  const sessions = useOpenSpaceSessionIds();
  return (
    <For each={sessions.spaceIds()}>
      {(spaceId) => <OpenSpacePresenceMarkers spaceId={spaceId} />}
    </For>
  );
}

function OpenSpacePresenceMarkers(props: {
  readonly spaceId: string;
}): JSX.Element {
  const presence = useOpenSpacePresence(() => props.spaceId);
  const myId = useMyId();
  useSpacePersonCues({
    people: () => presence.people().map((person) => person.id),
    live: presence.live,
    selfId: myId,
  });
  return (
    <Show
      when={!presence.isLoading()}
      fallback={<AbsentWhilePending reason="invisible" />}
    >
      <SpacePresenceMarkers
        activity={presence.ownActivity()}
        people={presence.people().map((person) => person.id)}
        idle={[
          ...presence
            .people()
            .filter((person) => presence.idle().has(person.id))
            .map((person) => person.id),
          ...(presence.ownIdle() &&
          !presence.people().some((person) => person.id === myId())
            ? [myId()]
            : []),
        ]}
      />
    </Show>
  );
}
