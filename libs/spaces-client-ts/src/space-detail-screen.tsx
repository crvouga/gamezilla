import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { ActiveSpace } from './active-space';
import { useSpacePresence } from './public-use-space-presence';
import { useReopenLostHostSession } from './reopen-lost-host-session';
import { SpaceDetailInitialLoading } from './space-detail-initial-loading';
import { SpaceDetailPhases } from './space-detail-phases';
import { SpaceEndedScreen } from './space-ended-screen';
import { SpaceJoinPrompt } from './space-join-prompt';
import { SpaceManagementProvider } from './space-management-context';
import { ReachableSpace } from './space-reachability';
import { SpaceRoomProvider } from './space-room-context';
import { useSpaceRouteId } from './space-routes';
import { SpacesNavProvider } from './spaces-nav-context';
import { useSpaceByLink } from './use-space-by-link';

/** Route entry point — reads `id` from the route and dispatches to atoms. */
export function SpaceDetailScreen(): JSX.Element {
  const spaceId = useSpaceRouteId();

  return (
    <SpacesNavProvider>
      <SpaceManagementProvider spaceId={spaceId()}>
        <Show
          when={spaceId().length > 0}
          fallback={<SpaceDetailInitialLoading spaceId="" />}
        >
          <SpaceRoomProvider spaceId={spaceId()}>
            <SpaceDetailBody spaceId={spaceId()} />
          </SpaceRoomProvider>
        </Show>
      </SpaceManagementProvider>
    </SpacesNavProvider>
  );
}

function SpaceDetailBody(props: { readonly spaceId: string }): JSX.Element {
  const linkAnswered = useSpaceByLink(() => props.spaceId);
  const presence = useSpacePresence(() => props.spaceId);
  useReopenLostHostSession(() => props.spaceId);

  return (
    <SpaceDetailPhases
      presence={presence()}
      stage={(live) => (
        <ReachableSpace spaceId={props.spaceId}>
          <ActiveSpace spaceId={props.spaceId} live={live()} />
        </ReachableSpace>
      )}
      ended={<SpaceEndedScreen spaceId={props.spaceId} />}
      join={
        <SpaceJoinPrompt
          spaceId={props.spaceId}
          linkAnswered={linkAnswered()}
        />
      }
    />
  );
}
