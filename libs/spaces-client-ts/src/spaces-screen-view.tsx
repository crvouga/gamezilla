import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { CollectionScreen } from '@pkgs/ui-root-client-ts/collection-screen';
import { PlusIcon } from '@pkgs/ui-root-client-ts/icons';
import type { ScreenBasePrimaryAction } from '@pkgs/ui-root-client-ts/screen-base-types';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import type { SpaceCardData, SpaceCardQuickActions } from './space-card-view';
import type { SpacesLobbyStatus } from './spaces-lobby-view';
import { SpacesLobbyView } from './spaces-lobby-view';

export type SpacesScreenViewProps = {
  /** `loading` until local data and both lobby reads have answered. */
  readonly status: SpacesLobbyStatus;
  /** Live spaces the viewer hosts; shown as "Hosting N spaces" when any. */
  readonly hostedCount: number;
  /** Spaces to show, open-on-this-device first. */
  readonly spaces: readonly SpaceCardData[];
  /** Spaces the viewer hosted that have stopped, folded away. */
  readonly stoppedSpaces?: readonly SpaceCardData[] | undefined;
  /** A refused start / stop / leave, floated over the lobby. */
  readonly notice?: JSX.Element;
  readonly recommended?: JSX.Element | undefined;
  readonly onStartSpace: ScreenBasePrimaryAction['operation'];
  readonly onOpenSpace: (spaceId: string) => void;
  /** Quick actions shown on each space card (Stop, Leave, Rename, Copy link). */
  readonly cardActions?: SpaceCardQuickActions | undefined;
};

/**
 * `/` (the Spaces tab), presentational: the lobby with its loading, empty
 * and populated states and the "New space" action. `SpacesScreen` wires it
 * to local data, space creation and navigation.
 */
export function SpacesScreenView(props: SpacesScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const primaryAction = createMemo(
    (): ScreenBasePrimaryAction => ({
      labels: {
        idle: t`New space`,
        loading: t`Opening…`,
        success: t`Ready`,
        error: t`Couldn't open`,
      },
      operation: () => props.onStartSpace(),
      successCue: 'space-joined',
      successHoldMs: 0,
      icon: PlusIcon,
      dataSet: { testid: Handles.spaceStart },
    })
  );
  return (
    <CollectionScreen
      screenId="spaces"
      breadcrumbs={[{ name: <Trans>Spaces</Trans> }]}
      primaryAction={primaryAction()}
    >
      <ToastStack placement="above-actions">{props.notice}</ToastStack>
      <SpacesLobbyView
        status={props.status}
        hostedCount={props.hostedCount}
        spaces={props.spaces}
        stoppedSpaces={props.stoppedSpaces}
        recommended={props.recommended}
        onOpenSpace={props.onOpenSpace}
        cardActions={props.cardActions}
      />
    </CollectionScreen>
  );
}
