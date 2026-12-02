import type { Notification } from '@libs/notifications-shared-ts/notification';
import type {
  NotificationAction,
  NotificationCardActions,
} from '@libs/notifications-shared-ts/notification-action';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { notificationActionCue } from './notification-action-cue';

export type NotificationActionEmphasis = 'primary' | 'secondary';

export function primaryNotificationActionId(
  actions: readonly NotificationAction[]
): string | undefined {
  return actions.find((action) => action.destructive !== true)?.id;
}

export type NotificationActionButtonProps = {
  readonly interaction: Notification;
  readonly action: NotificationAction;
  readonly actions: NotificationCardActions;
  readonly emphasis: NotificationActionEmphasis;
  readonly testID?: string | undefined;
};

/**
 * One published answer on an inbox card: a small pill that shows its own
 * progress, success and retryable failure. The main answer is the solid
 * primary pill; every other choice is a neutral outline beside it.
 */
export function NotificationActionButton(
  props: NotificationActionButtonProps
): JSX.Element {
  const { t } = useLingui();
  const mutation = useMutationButton({
    operation: () =>
      props.actions.performAction(props.interaction.id, props.action.id),
    labels: {
      get idle() {
        return props.action.label;
      },
      get loading() {
        return t`Working…`;
      },
      get success() {
        return t`Done`;
      },
      get error() {
        return t`Failed`;
      },
    },
    successHoldMs: 0,
    get disabled() {
      return props.action.disabled === true;
    },
    get successCue() {
      return notificationActionCue(props.action);
    },
  });

  return (
    <Button
      {...mutation.buttonProps}
      variant={props.emphasis === 'primary' ? 'solid' : 'outline'}
      size="sm"
      intent={props.emphasis === 'primary' ? 'primary' : 'neutral'}
      dataSet={
        props.testID !== undefined ? { testid: props.testID } : undefined
      }
    />
  );
}
