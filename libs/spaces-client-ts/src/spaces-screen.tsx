import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { ScreenBasePrimaryAction } from '@pkgs/ui-root-client-ts/screen-base-types';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { useRequestEndSpace } from './end-space-modal-provider';
import { useRequestLeaveSpace } from './leave-space-modal-provider';
import type { SpaceCardQuickActions } from './space-card-view';
import { LobbyRefusedChangeNotice } from './space-refused-change-notice';
import { openSpaceDetail } from './space-routes';
import { SpacesScreenView } from './spaces-screen-view';
import { useCreateSpace } from './use-create-space';
import { useSpacesListReady } from './use-spaces-list-ready';
import { useSpacesLobby } from './use-spaces-lobby';

const RecommendedSpacesSection = deferredComponent(
  () => import('./recommended-spaces-section'),
  'RecommendedSpacesSection',
  { fallback: () => null }
);

const RenameSpaceModal = deferredComponent(
  () => import('./rename-space-modal'),
  'RenameSpaceModal',
  { fallback: () => null }
);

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

function spaceShareUrl(origin: string | undefined, spaceId: string): string {
  if (origin !== undefined && origin.length > 0) {
    return `${origin}/space/${spaceId}`;
  }
  return `/space/${spaceId}`;
}

/** `/`: wires `SpacesScreenView` to local data, creation and navigation. */
export function SpacesScreen(): JSX.Element {
  const router = useRouter();
  const env = useOptionalClientEnv();
  const startSpace = useStartSpace();
  const listReady = useSpacesListReady();
  const lobby = useSpacesLobby();
  const requestEndSpace = useRequestEndSpace();
  const requestLeaveSpace = useRequestLeaveSpace();
  const [renamingSpaceId, setRenamingSpaceId] = createSignal<string | null>(
    null
  );
  const cardActions: SpaceCardQuickActions = {
    onEnd: (spaceId) => requestEndSpace(spaceId),
    onLeave: (spaceId) => requestLeaveSpace(spaceId),
    onRename: (spaceId) => setRenamingSpaceId(spaceId),
    onCopyLink: async (spaceId) => {
      await env?.clipboard.writeText(spaceShareUrl(env.origin(), spaceId));
    },
  };
  return (
    <>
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
        cardActions={cardActions}
      />
      <Show when={renamingSpaceId()} keyed>
        {(spaceId) => (
          <RenameSpaceModal
            spaceId={spaceId}
            visible
            onClose={() => setRenamingSpaceId(null)}
          />
        )}
      </Show>
    </>
  );
}
