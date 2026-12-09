import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { ActiveSpaceBody } from './active-space-body';
import { useRequestLeaveSpace } from './leave-space-modal-provider';
import { closeSpaceDetail } from './space-routes';
import { useRequestStopSpace } from './stop-space-modal-provider';

export type ActiveSpaceProps = {
  spaceId: string;
  live: boolean;
};

/**
 * Wrapper around a space session, `live` once the viewer's session is open. Its chrome owns share, rename and
 * the people in it; end/leave confirms live in their slice modal providers
 * so they stay mounted through loading → success when membership changes.
 */
export function ActiveSpace(props: ActiveSpaceProps): JSX.Element {
  const router = useRouter();
  const requestStopSpace = useRequestStopSpace();
  const requestLeaveSpace = useRequestLeaveSpace();
  const onPressHome = (): void => {
    closeSpaceDetail(router);
  };

  return (
    <StackVertical grow testId={props.live ? Handles.spaceActive : undefined}>
      <ActiveSpaceBody
        spaceId={props.spaceId}
        live={props.live}
        onRequestStop={() => requestStopSpace(props.spaceId)}
        onRequestLeave={() => requestLeaveSpace(props.spaceId)}
        onPressHome={onPressHome}
      />
    </StackVertical>
  );
}
