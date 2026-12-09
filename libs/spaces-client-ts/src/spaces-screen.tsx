import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { ScreenBasePrimaryAction } from '@pkgs/ui-root-client-ts/screen-base-types';
import type { JSX } from '@solidjs/web';
import { RecommendedSpacesSection } from './recommended-spaces-section';
import { LobbyRefusedChangeNotice } from './space-refused-change-notice';
import { openSpaceDetail } from './space-routes';
import { SpacesScreenView } from './spaces-screen-view';
import { useSpacesListReady } from './use-spaces-list-ready';
import { useSpacesLobby } from './use-spaces-lobby';
import { useStartSpace } from './use-start-space';

function useOpenNewSpace(): ScreenBasePrimaryAction['operation'] {
  const router = useRouter();
  const startSpace = useStartSpace();
  return async () => {
    const result = await startSpace();
    if (result.kind === 'limited') return 'declined';
    openSpaceDetail(router, result.spaceId);
    return undefined;
  };
}

/** `/`: wires `SpacesScreenView` to local data, creation and navigation. */
export function SpacesScreen(): JSX.Element {
  const router = useRouter();
  const startSpace = useOpenNewSpace();
  const listReady = useSpacesListReady();
  const lobby = useSpacesLobby();
  return (
    <SpacesScreenView
      status={listReady() ? lobby.status() : 'loading'}
      hostedCount={lobby.hostedCount()}
      spaces={lobby.spaces()}
      stoppedSpaces={lobby.stoppedSpaces()}
      notice={<LobbyRefusedChangeNotice />}
      recommended={
        <RecommendedSpacesSection
          onJoinSpace={(spaceId) => openSpaceDetail(router, spaceId)}
        />
      }
      onStartSpace={startSpace}
      onOpenSpace={(spaceId) => openSpaceDetail(router, spaceId)}
    />
  );
}
