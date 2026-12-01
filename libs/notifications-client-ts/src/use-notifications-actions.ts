import {
  archiveNotification,
  dismissNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from '@libs/notifications-shared-ts/notification-mutations';
import { performNotificationAction } from '@libs/notifications-shared-ts/perform-notification-action';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { type Accessor, createSignal } from 'solid-js';
import { InboxChoiceRefused } from './inbox-choice-failure';
import { waitForSettledOperation } from './wait-for-settled-operation';

export type NotificationsActions = {
  readonly markRead: (interactionId: string) => Promise<void>;
  readonly markAllRead: () => Promise<void>;
  readonly archive: (interactionId: string) => Promise<void>;
  readonly dismiss: (interactionId: string) => Promise<void>;
  readonly performAction: (
    interactionId: string,
    actionId: string
  ) => Promise<void>;
  readonly lastActionId: Accessor<string | null>;
};

async function accepted(submitting: Promise<MutateResult>): Promise<string> {
  const submitted = await submitting;
  if (submitted.ok) return submitted.mutationId;
  const [refusal] = submitted.failures;
  throw new InboxChoiceRefused(
    refusal?.code ?? 'REFUSED',
    refusal?.message ?? 'The change was refused.'
  );
}

export function useNotificationsActions(): NotificationsActions {
  const client = useMutationClient();
  const engine = useSyncEngine();
  const timers = useTimers();
  const [lastActionId, setLastActionId] = createSignal<string | null>(null);

  const choose = async (submitting: Promise<MutateResult>): Promise<void> => {
    await accepted(submitting);
  };

  const performAction = async (
    notificationId: string,
    actionId: string
  ): Promise<void> => {
    const mutationId = await accepted(
      client.mutate(performNotificationAction, { notificationId, actionId })
    );
    setLastActionId(mutationId);
    const outcome = await waitForSettledOperation(
      engine.openOperation(performNotificationAction, { mutationId }),
      timers
    );
    if (outcome.phase === 'succeeded') return;
    if (outcome.phase === 'rejected')
      throw new InboxChoiceRefused(outcome.code, outcome.message);
    throw new Error(`Notification action ${actionId} ended ${outcome.phase}`);
  };

  return {
    markRead: (notificationId) =>
      choose(client.mutate(markNotificationRead, { notificationId })),
    markAllRead: () => choose(client.mutate(markAllNotificationsRead, {})),
    archive: (notificationId) =>
      choose(client.mutate(archiveNotification, { notificationId })),
    dismiss: (notificationId) =>
      choose(client.mutate(dismissNotification, { notificationId })),
    performAction,
    lastActionId,
  };
}
