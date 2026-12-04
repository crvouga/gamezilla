import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { ScreenBasePrimaryAction } from '@pkgs/ui-root-client-ts/screen-base-types';
import type { JSX } from '@solidjs/web';
import { RecommendedSpacesSection } from './recommended-spaces-section';
import { LobbyRefusedChangeNotice } from './space-refused-change-notice';
import { openSpaceDetail } from './space-routes';
import { SpacesScreenView } from './spaces-screen-view';
import { useCreateSpace } from './use-create-space';
import { useSpacesListReady } from './use-spaces-list-ready';
import { useSpacesLobby } from './use-spaces-lobby';

function useStartSpace(): ScreenBasePrimaryAction['operation'] {
  const router = useRouter();
  const createSpace = useCreateSpace();
  return async () => {
    const result = await createSpace();
    if (result.kind === 'limited') return 'declined';
    openSpaceDetail(router, result.spaceId);
    return undefined;
  };
}

/** `/`: wires `SpacesScreenView` to local data, creation and navigation. */
export function SpacesScreen(): JSX.Element {
  const router = useRouter();
  const startSpace = useStartSpace();
  const listReady = useSpacesListReady();
  const lobby = useSpacesLobby();
  return (
    <SpacesScreenView
      status={listReady() ? lobby.status() : 'loading'}
      hostedCount={lobby.hostedCount()}
      spaces={lobby.spaces()}
      notice={<LobbyRefusedChangeNotice />}
      recommended={
        <RecommendedSpacesSection
          onJoinSpace={(spaceId) => openSpaceDetail(router, spaceId)}
        />
      }
      onCreateSpace={startSpace}
      onOpenSpace={(spaceId) => openSpaceDetail(router, spaceId)}
    />
  );
}
