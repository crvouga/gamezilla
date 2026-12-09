import { type Accessor, createMemo, mapArray } from 'solid-js';
import type { SpaceCardData } from './space-card-view';
import type { SpacesLobbyStatus } from './spaces-lobby-view';
import { useHostedSpaceCount } from './use-hosted-space-count';
import { useJoinableLiveSpaceIds } from './use-joinable-live-space-ids';
import { useOpenSpaceSessionIds } from './use-open-space-session-ids';
import { useSpaceCardData } from './use-space-card-data';
import { useStoppedSpaceIds } from './use-stopped-space-ids';

export type SpacesLobbyRead = {
  readonly status: Accessor<SpacesLobbyStatus>;
  readonly hostedCount: Accessor<number>;
  readonly spaces: Accessor<readonly SpaceCardData[]>;
  readonly stoppedSpaces: Accessor<readonly SpaceCardData[]>;
};

function sortCurrentSpacesFirst(
  spaceIds: readonly string[],
  openSet: ReadonlySet<string>
): string[] {
  return [...spaceIds].sort((a, b) => {
    const aOpen = openSet.has(a) ? 0 : 1;
    const bOpen = openSet.has(b) ? 0 : 1;
    return aOpen - bOpen;
  });
}

export function useSpacesLobby(): SpacesLobbyRead {
  const hosted = useHostedSpaceCount();
  const joinable = useJoinableLiveSpaceIds();
  const open = useOpenSpaceSessionIds();
  const orderedIds = createMemo(() =>
    sortCurrentSpacesFirst(joinable.spaceIds(), new Set(open.spaceIds()))
  );
  const stopped = useStoppedSpaceIds();
  const cards = mapArray(orderedIds, (spaceId) =>
    useSpaceCardData(() => spaceId)
  );
  const stoppedCards = mapArray(stopped.spaceIds, (spaceId) =>
    useSpaceCardData(() => spaceId)
  );
  return {
    status: () =>
      hosted.isLoading() ||
      joinable.isLoading() ||
      open.isLoading() ||
      stopped.isLoading() ||
      cards().some((card) => card().loading) ||
      stoppedCards().some((card) => card().loading)
        ? 'loading'
        : 'ready',
    hostedCount: hosted.count,
    spaces: createMemo(() =>
      cards()
        .map((card) => card())
        .filter((card) => !card.stopped)
        .map((card) => {
          const hostedByViewer = joinable.hostedIds().has(card.spaceId);
          return {
            ...card,
            hostedByViewer,
            canStop: hostedByViewer || card.canStop === true,
            canRename: hostedByViewer || card.canRename === true,
            canLeave: hostedByViewer ? false : card.canLeave === true,
          };
        })
    ),
    stoppedSpaces: createMemo(() =>
      stoppedCards()
        .map((card) => card())
        .filter((card) => card.stopped)
        .map((card) => ({ ...card, hostedByViewer: true }))
    ),
  };
}
