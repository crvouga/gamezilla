import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { SpaceJoinSnapshot } from '@libs/spaces-shared-ts/resolve-space-join-snapshot';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import { useBreadcrumbNav } from '@pkgs/ui-root-client-ts/use-breadcrumb-nav';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { useRequestLeaveSpace } from './leave-space-modal-provider';
import { SpaceEndedScreen } from './space-ended-screen';
import type { SpaceJoinStatus } from './space-join-screen-view';
import { SpaceJoinScreenView } from './space-join-screen-view';
import { SpaceProbe } from './space-probe';
import { useCheckConnection } from './use-check-connection';
import { useJoinSpace } from './use-join-space';
import { useSpaceCan } from './use-space-can';
import { useSpaceCardData } from './use-space-card-data';
import { useKnownSpaceTitle } from './use-space-display-title';
import { useSpaceHostConnection } from './use-space-host-connection';
import { useSpaceJoinSnapshot } from './use-space-join-snapshot';

export type SpaceJoinPromptProps = {
  spaceId: string;
  /** The server has answered for this link (see `useSpaceByLink`). */
  linkAnswered: boolean;
};

function useJoinAction(spaceId: () => string, onOffline: () => void) {
  const { t } = useLingui();
  const joinSpace = useJoinSpace();
  const checkConnection = useCheckConnection();
  const persisted = useMutationFeedback('joinSpace', () => ({
    spaceId: spaceId(),
  }));
  return {
    pending: () => persisted()?.status === 'pending',
    join: async (): Promise<void> => {
      if (persisted()?.status !== 'pending' && !(await checkConnection())) {
        onOffline();
        throw new Error(t`Joining someone else's space needs a connection.`);
      }
      await joinSpace(spaceId());
    },
  };
}

function useRetryConnection(): () => Promise<void> {
  const { t } = useLingui();
  const checkConnection = useCheckConnection();
  return async () => {
    if (!(await checkConnection())) throw new Error(t`You're still offline.`);
  };
}

/** The join screen's status, or null once the space has ended (the ended screen takes over). */
function joinScreenStatus(snapshot: SpaceJoinSnapshot): SpaceJoinStatus | null {
  return snapshot.status === 'ended' ? null : snapshot.status;
}

/** `/space/:id` for a space the viewer is not in: wires `SpaceJoinScreenView`. */
export function SpaceJoinPrompt(props: SpaceJoinPromptProps): JSX.Element {
  const nav = useBreadcrumbNav();
  const snapshot = useSpaceJoinSnapshot(
    () => props.spaceId,
    () => props.linkAnswered
  );
  const [joinOffline, setJoinOffline] = createSignal(false);
  const connection = useSpaceHostConnection();
  const space = useSpaceCardData(() => props.spaceId);
  const title = useKnownSpaceTitle(() => props.spaceId);
  const retry = useRetryConnection();
  const canLeave = useSpaceCan(() => props.spaceId, PERMISSION.spacesLeave);
  const requestLeave = useRequestLeaveSpace();
  const join = useJoinAction(
    () => props.spaceId,
    () => setJoinOffline(true)
  );

  return (
    <Show
      when={joinScreenStatus(snapshot())}
      fallback={<SpaceEndedScreen spaceId={props.spaceId} />}
    >
      {(status) => (
        <>
          <SpaceProbe testId="space-join-snapshot">
            {JSON.stringify(snapshot())}
          </SpaceProbe>
          <SpaceJoinScreenView
            title={title()}
            status={status()}
            connection={connection()}
            needsConnection={joinOffline() || connection() === 'offline'}
            space={space().loading ? null : space()}
            canLeave={canLeave()}
            joinPending={join.pending()}
            joinDisabled={props.spaceId.length === 0}
            onJoin={join.join}
            onLeave={() => requestLeave(props.spaceId)}
            onBackToSpaces={nav('/')}
            onRetry={retry}
          />
        </>
      )}
    </Show>
  );
}
