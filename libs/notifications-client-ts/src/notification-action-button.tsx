import type { Notification } from '@libs/notifications-shared-ts/notification';
import type {
  NotificationAction,
  NotificationCardActions,
} from '@libs/notifications-shared-ts/notification-action';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { inboxChoiceFailure } from './inbox-choice-failure';
import { useInboxChoiceFailureText } from './inbox-choice-failure-notice';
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
 * progress and tells a failure in a toast it can be retried from. The
 * card updates in place on success, so nothing repeats it. The main answer
 * is the solid primary pill; every other choice is a neutral outline beside
 * it.
 */
export function NotificationActionButton(
  props: NotificationActionButtonProps
): JSX.Element {
  const { t } = useLingui();
  const failureText = useInboxChoiceFailureText();
  const mutation: UseMutationButtonResult = useMutationButton({
    operation: () =>
      props.actions.performAction(props.interaction.id, props.action.id),
    labels: {
      get idle() {
        return props.action.label;
      },
      get loading() {
        return t`Working…`;
      },
      get error() {
        return failureText(inboxChoiceFailure(mutation.error(), true));
      },
    },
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
