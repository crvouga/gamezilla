import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { usePublishLiveSpace } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { useRequestLeaveSpace } from './leave-space-modal-provider';
import { SpaceLivePill } from './space-live-pill';
import { resolveMiniplayerMode } from './space-miniplayer-layout';
import { useRequestStopSpace } from './stop-space-modal-provider';
import { useSpaceMiniplayerVisibleSpaceIds } from './use-space-miniplayer-visible-space-ids';

const ActiveSpacesDropdown = deferredComponent(
  () => import('./active-spaces-dropdown'),
  'ActiveSpacesDropdown',
  { fallback: () => null }
);

type Placement = 'bar' | 'dock';

function PublishToAppBar(props: { readonly pill: JSX.Element }): JSX.Element {
  usePublishLiveSpace(props.pill);
  return null;
}

/**
 * The spaces still running while a person is elsewhere in the app (state C):
 * a `LiveSpacePill` set into the wide app bar, or docked above a phone's
 * tab bar. One space's pill reopens it; several give a count that opens
 * the space dropdown.
 */
export function SpaceMiniplayer(): JSX.Element {
  const { t } = useLingui();
  const { paintReady } = useSyncEngine();
  const layout = useLayoutMode();
  const spaceIds = useSpaceMiniplayerVisibleSpaceIds();
  const requestStopSpace = useRequestStopSpace();
  const requestLeaveSpace = useRequestLeaveSpace();
  const mode = createMemo(() => resolveMiniplayerMode(spaceIds()));
  const single = createMemo(() => {
    const current = mode();
    return current.mode === 'single' ? current.primarySpaceId : null;
  });

  const pill = (placement: Placement): JSX.Element => (
    <Show
      when={single()}
      keyed
      fallback={
        <ActiveSpacesDropdown
          spaceIds={spaceIds()}
          placement={placement === 'dock' ? 'top-end' : 'bottom-end'}
          requestStopSpace={requestStopSpace}
          requestLeaveSpace={requestLeaveSpace}
          trigger={(trigger) => (
            <LiveSpacePill
              {...trigger}
              title={t`${spaceIds().length} live spaces`}
              label={t`Show your ${spaceIds().length} live spaces`}
              placement={placement}
              testId={Handles.spaceMiniplayer}
              onOpen={trigger.onPress}
            />
          )}
        />
      }
    >
      {(spaceId) => <SpaceLivePill spaceId={spaceId} placement={placement} />}
    </Show>
  );

  return (
    <Show
      when={paintReady() && mode().mode !== 'hidden'}
      fallback={<AbsentWhilePending reason="floating" />}
    >
      <Show when={layout() === 'wide'} fallback={pill('dock')}>
        <PublishToAppBar pill={pill('bar')} />
      </Show>
    </Show>
  );
}
