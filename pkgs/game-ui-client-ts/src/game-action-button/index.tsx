import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { ButtonVariant } from '@pkgs/ui-root-client-ts/button-face';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

/**
 * Consistent inline progress, acknowledgement and retry for game commands.
 * `solid` is the one thing to do next, in the primary fill; every other command is a
 * neutral outline, so a row of them never competes with it.
 */
export function GameActionButton(props: {
  title: JSX.Element;
  operation: () => Promise<void>;
  disabled?: boolean;
  variant?: ButtonVariant;
  fullWidth?: boolean;
  /**
   * `sm` inside a compact seat row, `lg` for a lobby's one command;
   * defaults to the regular height.
   */
  size?: 'sm' | 'lg' | undefined;
  icon?: IconComponent | undefined;
  endIcon?: JSX.Element | undefined;
  loadingLabel?: JSX.Element;
  successLabel?: JSX.Element;
  successHoldMs?: number | undefined;
  dataSet?: ComponentDataSet;
}): JSX.Element {
  const action = useMutationButton({
    operation: () => props.operation(),
    get successHoldMs() {
      return props.successHoldMs;
    },
    labels: {
      get idle() {
        return props.title;
      },
      get loading() {
        return (
          <Show when={props.loadingLabel} fallback={<Trans>Working…</Trans>}>
            {props.loadingLabel}
          </Show>
        );
      },
      get success() {
        return (
          <Show when={props.successLabel} fallback={<Trans>Done</Trans>}>
            {props.successLabel}
          </Show>
        );
      },
      error: <Trans>Try again</Trans>,
    },
    get disabled() {
      return props.disabled;
    },
  });
  return (
    <Button
      {...action.buttonProps}
      variant={props.variant ?? 'outline'}
      intent={props.variant === 'solid' ? 'primary' : 'neutral'}
      fullWidth={props.fullWidth}
      size={props.size}
      icon={props.icon}
      endIcon={props.endIcon}
      dataSet={props.dataSet}
    />
  );
}
