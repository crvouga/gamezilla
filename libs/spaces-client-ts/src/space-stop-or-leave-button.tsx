import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { RequestLeaveSpaceOptions } from './leave-space-modal-provider';
import type { RequestStopSpaceOptions } from './stop-space-modal-provider';
import { useSpaceCan } from './use-space-can';

export type SpaceEndOrLeaveButtonProps = {
  spaceId: string;
  /** Injected so this button can render inside portaled sheets. */
  requestStopSpace: (
    spaceId: string,
    options?: RequestStopSpaceOptions
  ) => void;
  /** Injected so this button can render inside portaled sheets. */
  requestLeaveSpace: (
    spaceId: string,
    options?: RequestLeaveSpaceOptions
  ) => void;
};

/** Miniplayer control, presentational: Stop for the host, Leave for a guest. */
export function SpaceStopOrLeaveButtonView(props: {
  readonly canStop: boolean;
  readonly onPress: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      size="sm"
      intent="neutral"
      onClick={() => props.onPress()}
      aria-label={props.canStop ? t`Stop space` : t`Leave space`}
      title={
        <Show when={props.canStop} fallback={<Trans>Leave</Trans>}>
          <Trans>Stop</Trans>
        </Show>
      }
    />
  );
}

/**
 * Miniplayer control: ends as host or leaves as guest. Requestors are injected
 * from above portal boundaries (portals lose context).
 */
export function SpaceStopOrLeaveButton(
  props: SpaceEndOrLeaveButtonProps
): JSX.Element {
  const canStopSpace = useSpaceCan(() => props.spaceId, PERMISSION.spacesStop);
  const onPress = (): void => {
    if (canStopSpace()) {
      props.requestStopSpace(props.spaceId);
      return;
    }
    props.requestLeaveSpace(props.spaceId);
  };

  return (
    <SpaceStopOrLeaveButtonView canStop={canStopSpace()} onPress={onPress} />
  );
}
