import type { NotificationFilter } from '@libs/notifications-shared-ts/notification';
import type { NotificationCardActions } from '@libs/notifications-shared-ts/notification-action';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { useUnlock } from '@libs/permissions-client-ts/unlock';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { NotificationsArt } from '@pkgs/ui-root-client-ts/illustration';
import { useScreenActive } from '@pkgs/ui-root-client-ts/screen-focus';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show, untrack } from 'solid-js';
import { InboxActionOutcomeReporter } from './inbox-action-outcome-reporter';
import {
  type InboxChoiceFailure,
  inboxChoiceFailure,
} from './inbox-choice-failure';
import { useInboxInvitation } from './inbox-invitation';
import { NotificationCard } from './notification-card';
import { NotificationsScreenView } from './notifications-screen-view';
import { useNotifications } from './use-notifications';
import {
  type NotificationsActions,
  useNotificationsActions,
} from './use-notifications-actions';

export type NotificationsScreenProps = {
  readonly initialFilter?: NotificationFilter | undefined;
};

function UnlockOnArrival(props: {
  readonly decision: ReturnType<typeof useDecision>;
}): JSX.Element {
  const unlock = useUnlock();
  const invitation = useInboxInvitation();
  const active = useScreenActive();
  createEffect(active, (isActive) => {
    if (!isActive) return;
    invitation.once(() => unlock.run(untrack(() => props.decision())));
  });
  return null;
}

function reportingActions(
  raw: NotificationsActions,
  report: (failure: InboxChoiceFailure | null) => void,
  online: () => boolean,
  told: (mutationId: string) => void
): NotificationCardActions {
  const settle = (run: () => Promise<void>): Promise<void> =>
    run().then(
      () => {
        report(null);
      },
      (error: unknown) => {
        report(inboxChoiceFailure(error, online()));
      }
    );
  const performAction = (id: string, actionId: string): Promise<void> => {
    const before = raw.lastActionId();
    return raw.performAction(id, actionId).then(
      () => {
        report(null);
      },
      (error: unknown) => {
        const submitted = raw.lastActionId();
        if (submitted !== null && submitted !== before) told(submitted);
        throw error;
      }
    );
  };
  return {
    markRead: (id) => settle(() => raw.markRead(id)),
    archive: (id) => settle(() => raw.archive(id)),
    performAction,
  };
}

function useInboxChoices() {
  const sync = useSyncEngine();
  const rawActions = useNotificationsActions();
  const [failure, setFailure] = createSignal<InboxChoiceFailure | null>(null);
  const [marking, setMarking] = createSignal(false);
  const online = (): boolean => sync.getStatus().online;
  const toldMutationIds = new Set<string>();
  const actions = reportingActions(rawActions, setFailure, online, (id) =>
    toldMutationIds.add(id)
  );
  const markAllRead = async (): Promise<void> => {
    setMarking(true);
    try {
      await rawActions.markAllRead();
      setFailure(null);
    } catch (error: unknown) {
      setFailure(inboxChoiceFailure(error, online()));
    } finally {
      setMarking(false);
    }
  };
  let sawOffline = false;
  createEffect(
    () => sync.status().online,
    (isOnline) => {
      if (!isOnline) {
        sawOffline = true;
        return;
      }
      if (sawOffline) {
        sawOffline = false;
        setFailure((current) =>
          current === 'connection-missing' ? null : current
        );
      }
    }
  );
  return {
    actions,
    failure,
    marking,
    markAllRead,
    lastActionId: rawActions.lastActionId,
    online,
    reportLate: (mutationId: string, late: InboxChoiceFailure) => {
      if (!toldMutationIds.has(mutationId)) setFailure(late);
    },
  };
}

function NotificationsInbox(props: {
  readonly initialFilter?: NotificationFilter | undefined;
}): JSX.Element {
  const inbox = useNotifications({
    get filter() {
      return props.initialFilter;
    },
  });
  const choices = useInboxChoices();
  return (
    <>
      <Show when={choices.lastActionId()} keyed>
        {(mutationId) => (
          <InboxActionOutcomeReporter
            mutationId={mutationId}
            online={choices.online}
            onFailure={(late) => choices.reportLate(mutationId, late)}
          />
        )}
      </Show>
      <NotificationsScreenView
        sections={inbox.sections()}
        isLoading={inbox.isLoading()}
        filter={inbox.filter()}
        failure={choices.failure()}
        markingAllRead={choices.marking()}
        renderCard={(interaction) => (
          <NotificationCard
            interaction={interaction}
            actions={choices.actions}
          />
        )}
        onFilterChange={inbox.setFilter}
        onMarkAllRead={() => void choices.markAllRead()}
      />
    </>
  );
}

/** `/notifications`: wires `NotificationsScreenView` to permissions and the inbox. */
export function NotificationsScreen(
  props: NotificationsScreenProps
): JSX.Element {
  const decision = useDecision(PERMISSION.notificationsReceive);
  return (
    <DecisionGate
      decision={decision()}
      icon={NotificationsArt}
      denied={(denial) => (
        <>
          <UnlockOnArrival decision={decision} />
          <NotificationsScreenView
            sections={[]}
            isLoading={false}
            filter="all"
            failure={null}
            markingAllRead={false}
            denial={denial}
            renderCard={() => null}
            onFilterChange={() => undefined}
            onMarkAllRead={() => undefined}
          />
        </>
      )}
    >
      <NotificationsInbox initialFilter={props.initialFilter} />
    </DecisionGate>
  );
}
