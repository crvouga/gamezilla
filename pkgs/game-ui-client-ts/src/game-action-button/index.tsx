import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { ButtonVariant } from '@pkgs/ui-root-client-ts/button-face';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

/**
 * Consistent progress and failure for game commands: a spinner while the
 * command is pending, then (only if it fails, or `successLabel` is given) a
 * toast. The board moving is the acknowledgement of a command that worked.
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
  /** A toast for a command whose result the board does not show. */
  successLabel?: string;
  dataSet?: ComponentDataSet;
}): JSX.Element {
  const { t } = useLingui();
  const action = useMutationButton({
    operation: () => props.operation(),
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
        return props.successLabel;
      },
      get error() {
        return t`Couldn't do that`;
      },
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
