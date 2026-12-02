import {
  archiveNotification,
  dismissNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from '@libs/notifications-shared-ts/notification-mutations';
import { performNotificationAction } from '@libs/notifications-shared-ts/perform-notification-action';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  AnyServerMutation,
  MutateResult,
  Mutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  OperationSelection,
  OperationWatch,
} from '@pkgs/sync-engine-snapshots-client-ts/operation-observer';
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

export type NotificationsActionDeps = {
  readonly mutate: <A>(m: Mutation<A>, args: A) => Promise<MutateResult>;
  readonly openOperation: (
    def: AnyServerMutation,
    selection: OperationSelection
  ) => OperationWatch<unknown>;
  readonly timers: Timers;
};

export function createNotificationsActions(
  deps: NotificationsActionDeps
): NotificationsActions {
  const [lastActionId, setLastActionId] = createSignal<string | null>(null);

  const choose = async (submitting: Promise<MutateResult>): Promise<void> => {
    await accepted(submitting);
  };

  const performAction = async (
    notificationId: string,
    actionId: string
  ): Promise<void> => {
    const mutationId = await accepted(
      deps.mutate(performNotificationAction, { notificationId, actionId })
    );
    setLastActionId(mutationId);
    const outcome = await waitForSettledOperation(
      deps.openOperation(performNotificationAction, { mutationId }),
      deps.timers
    );
    if (outcome.phase === 'succeeded') return;
    if (outcome.phase === 'rejected')
      throw new InboxChoiceRefused(outcome.code, outcome.message);
    throw new Error(`Notification action ${actionId} ended ${outcome.phase}`);
  };

  return {
    markRead: (notificationId) =>
      choose(deps.mutate(markNotificationRead, { notificationId })),
    markAllRead: () => choose(deps.mutate(markAllNotificationsRead, {})),
    archive: (notificationId) =>
      choose(deps.mutate(archiveNotification, { notificationId })),
    dismiss: (notificationId) =>
      choose(deps.mutate(dismissNotification, { notificationId })),
    performAction,
    lastActionId,
  };
}

export function useNotificationsActions(): NotificationsActions {
  const client = useMutationClient();
  const engine = useSyncEngine();
  const timers = useTimers();
  return createNotificationsActions({
    mutate: (m, args) => client.mutate(m, args),
    openOperation: (def, selection) => engine.openOperation(def, selection),
    timers,
  });
}
