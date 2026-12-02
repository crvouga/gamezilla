import { performNotificationAction } from '@libs/notifications-shared-ts/perform-notification-action';
import { useMutationOutcome } from '@pkgs/sync-engine-client-ts/create-query';
import type { JSX } from '@solidjs/web';
import { createEffect } from 'solid-js';
import {
  type InboxChoiceFailure,
  inboxFailureOfOutcome,
} from './inbox-choice-failure';

export function InboxActionOutcomeReporter(props: {
  readonly mutationId: string;
  readonly online: () => boolean;
  readonly onFailure: (failure: InboxChoiceFailure) => void;
}): JSX.Element {
  const outcome = useMutationOutcome(performNotificationAction, () => ({
    mutationId: props.mutationId,
  }));
  createEffect(outcome, (settled) => {
    const failure = inboxFailureOfOutcome(settled, props.online());
    if (failure !== null) props.onFailure(failure);
  });
  return null;
}
