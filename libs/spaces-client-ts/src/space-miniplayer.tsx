import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { usePublishLiveSpace } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/live-space-pill';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { ActiveSpacesSheet } from './active-spaces-sheet';
import { useRequestEndSpace } from './end-space-modal-provider';
import { useRequestLeaveSpace } from './leave-space-modal-provider';
import { SpaceLivePill } from './space-live-pill';
import { resolveMiniplayerMode } from './space-miniplayer-layout';
import { useSpaceMiniplayerVisibleSpaceIds } from './use-space-miniplayer-visible-space-ids';

type Placement = 'bar' | 'dock';

/** The pill for what is minimized: one space, or a count of several. */
function LivePill(props: {
  readonly placement: Placement;
  readonly single: string | null;
  readonly count: number;
  readonly onOpenPicker: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.single}
      keyed
      fallback={
        <LiveSpacePill
          title={t`${props.count} live spaces`}
          label={t`Show your ${props.count} live spaces`}
          placement={props.placement}
          testId={Handles.spaceMiniplayer}
          onOpen={props.onOpenPicker}
        />
      }
    >
      {(spaceId) => (
        <SpaceLivePill spaceId={spaceId} placement={props.placement} />
      )}
    </Show>
  );
}

/** Hands the pill to the wide app bar for as long as it is mounted. */
function PublishToAppBar(props: { readonly pill: JSX.Element }): JSX.Element {
  usePublishLiveSpace(props.pill);
  return null;
}

/**
 * The spaces still running while a person is elsewhere in the app (state C):
 * a `LiveSpacePill` set into the wide app bar, or docked above a phone's
 * tab bar. One space's pill reopens it; several give a count that opens
 * the picker sheet.
 */
export function SpaceMiniplayer(): JSX.Element {
  const { paintReady } = useSyncEngine();
  const layout = useLayoutMode();
  const spaceIds = useSpaceMiniplayerVisibleSpaceIds();
  const [sheetOpen, setSheetOpen] = createSignal(false);
  const requestEndSpace = useRequestEndSpace();
  const requestLeaveSpace = useRequestLeaveSpace();
  const mode = createMemo(() => resolveMiniplayerMode(spaceIds()));
  const single = createMemo(() => {
    const current = mode();
    return current.mode === 'single' ? current.primarySpaceId : null;
  });

  createEffect(
    () => mode().mode !== 'stack',
    (one) => {
      if (one) setSheetOpen(false);
    }
  );

  const pill = (placement: Placement): JSX.Element => (
    <LivePill
      placement={placement}
      single={single()}
      count={spaceIds().length}
      onOpenPicker={() => setSheetOpen(true)}
    />
  );

  return (
    <Show when={paintReady() && mode().mode !== 'hidden'}>
      <Show when={layout() === 'wide'} fallback={pill('dock')}>
        <PublishToAppBar pill={pill('bar')} />
      </Show>
      <ActiveSpacesSheet
        spaceIds={spaceIds()}
        visible={sheetOpen()}
        onClose={() => setSheetOpen(false)}
        requestEndSpace={requestEndSpace}
        requestLeaveSpace={requestLeaveSpace}
      />
    </Show>
  );
}
