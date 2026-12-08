import type { Notification } from '@libs/notifications-shared-ts/notification';
import type { NotificationCardActions } from '@libs/notifications-shared-ts/notification-action';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { createHeldValue } from '@pkgs/game-ui-client-ts/held-value';
import type { JSX } from '@solidjs/web';
import {
  createContext,
  createMemo,
  createSignal,
  Show,
  useContext,
} from 'solid-js';

const FriendRequestDecisionModal = deferredComponent(
  () => import('./friend-request-decision-modal'),
  'FriendRequestDecisionModal',
  { fallback: () => null }
);

export type FriendRequestDecision = {
  readonly openId: () => string | null;
  readonly open: (
    interaction: Notification,
    actions: NotificationCardActions
  ) => void;
  readonly close: () => void;
};

const FriendRequestDecisionContext =
  createContext<FriendRequestDecision | null>(null);

export function FriendRequestDecisionProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const [shown, setShown] = createSignal<{
    interaction: Notification;
    actions: NotificationCardActions;
  } | null>(null);
  const held = createHeldValue(shown);
  const openId = createMemo(() => shown()?.interaction.id ?? null);
  const value: FriendRequestDecision = {
    openId,
    open: (interaction, actions) => setShown({ interaction, actions }),
    close: () => setShown(null),
  };
  return (
    <FriendRequestDecisionContext value={value}>
      {props.children}
      <Show when={held()} keyed>
        {(snapshot) => (
          <FriendRequestDecisionModal
            visible={shown() !== null}
            interaction={snapshot.interaction}
            actions={snapshot.actions}
            onClose={value.close}
          />
        )}
      </Show>
    </FriendRequestDecisionContext>
  );
}

export function useFriendRequestDecisionOptional(): FriendRequestDecision | null {
  return useContext(FriendRequestDecisionContext);
}
