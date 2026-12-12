import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { notificationActionCue } from '@libs/notifications-client-ts/notification-action-cue';
import { displayNotification } from '@libs/notifications-client-ts/notification-display';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import type { NotificationCardActions } from '@libs/notifications-shared-ts/notification-action';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ModalBody, ModalFooter } from '@pkgs/ui-root-client-ts/modal-parts';
import { useConfirmNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { createMemo, Show, untrack } from 'solid-js';
import { FriendProfileAvatar } from './friend-profile-avatar';
import { profileFromFriendRequestNotification } from './friend-request-notification-profile';
import { useFriendRequestDecision } from './use-friend-request-decision';

type FriendRequestDecision = ReturnType<typeof useFriendRequestDecision>;
type RequestProfile = ReturnType<typeof profileFromFriendRequestNotification>;

function findAction(
  interaction: Notification,
  id: string
): { id: string; label: string; soundKey?: string } | undefined {
  const action = interaction.actions.find((item) => item.id === id);
  if (action === undefined) return undefined;
  return {
    id: action.id,
    label: action.label,
    ...(action.soundKey !== undefined ? { soundKey: action.soundKey } : {}),
  };
}

function usernameFrom(interaction: Notification): string {
  return typeof interaction.payload['fromUsername'] === 'string'
    ? interaction.payload['fromUsername']
    : '';
}

function AcceptButton(props: {
  interaction: Notification;
  actions: NotificationCardActions;
  onDone: () => void;
  decision: FriendRequestDecision;
}): JSX.Element {
  const { t } = useLingui();
  const accept = createMemo(() => findAction(props.interaction, 'accept'));
  const username = createMemo(() => usernameFrom(props.interaction));
  const onAnswer = async (): Promise<void> => {
    await props.actions.performAction(props.interaction.id, 'accept');
    props.onDone();
  };
  const mutation: UseMutationButtonResult = useMutationButton({
    operation: () => props.decision.run(onAnswer),
    get disabled() {
      return props.decision.pending();
    },
    get labels() {
      return {
        idle: accept()?.label ?? t`Accept`,
        loading: t`Accepting…`,
        error: mutation.error()?.message ?? t`Couldn't accept`,
      };
    },
    get successCue() {
      return notificationActionCue(accept()) ?? 'friend-request-accepted';
    },
  });
  return (
    <Button
      {...mutation.buttonProps}
      intent="primary"
      size="md"
      {...(username().length > 0
        ? {
            dataSet: {
              testid: Handles.notificationsFriendRequestAccept(username()),
            },
          }
        : {})}
    />
  );
}

function DeclineButton(props: {
  interaction: Notification;
  actions: NotificationCardActions;
  onDone: () => void;
  decision: FriendRequestDecision;
}): JSX.Element {
  const { t } = useLingui();
  const decline = createMemo(() => findAction(props.interaction, 'decline'));
  const username = createMemo(() => usernameFrom(props.interaction));
  const onAnswer = async (): Promise<void> => {
    await props.actions.performAction(props.interaction.id, 'decline');
    props.onDone();
  };
  const mutation = useMutationButton({
    operation: () => props.decision.run(onAnswer),
    get disabled() {
      return props.decision.pending();
    },
    get labels() {
      return {
        idle: decline()?.label ?? t`Decline`,
        loading: t`Declining…`,
        error: t`Couldn't decline`,
      };
    },
    successCue: 'friend-request-declined',
  });
  return (
    <Button
      {...mutation.buttonProps}
      intent="neutral"
      variant="ghost"
      size="md"
      {...(username().length > 0
        ? {
            dataSet: {
              testid: Handles.notificationsFriendRequestDecline(username()),
            },
          }
        : {})}
    />
  );
}

function ViewProfileButton(props: {
  interaction: Notification;
  username: string;
  decision: FriendRequestDecision;
  onClose: () => void;
}): JSX.Element {
  const router = useRouter();
  const confirmNavigation = useConfirmNavigation();
  const onViewProfile = () => {
    if (props.decision.pending()) return;
    confirmNavigation(() =>
      untrack(() => {
        if (props.decision.pending()) return;
        props.onClose();
        const deepLink = props.interaction.deepLink;
        if (deepLink === undefined) return;
        router.push({
          pathname: deepLink.path,
          ...(deepLink.params !== undefined ? { params: deepLink.params } : {}),
        });
      })
    );
  };
  return (
    <Button
      title={<Trans>View profile</Trans>}
      intent="neutral"
      variant="ghost"
      size="md"
      disabled={props.decision.pending()}
      onClick={onViewProfile}
      {...(props.username.length > 0
        ? {
            dataSet: {
              testid: Handles.notificationsFriendRequestViewProfile(
                props.username
              ),
            },
          }
        : {})}
    />
  );
}

function RequestSummary(props: {
  profile: RequestProfile;
  title: string;
}): JSX.Element {
  return (
    <ModalBody>
      <StackVertical align="center" gap="sm">
        <Show when={props.profile.userId.length > 0}>
          <FriendProfileAvatar profile={props.profile} size="lg" />
        </Show>
        <P variant="bodyBold" align="center">
          {props.title}
        </P>
      </StackVertical>
    </ModalBody>
  );
}

export type FriendRequestDecisionModalProps = {
  readonly visible: boolean;
  readonly interaction: Notification;
  readonly actions: NotificationCardActions;
  readonly onClose: () => void;
};

export function FriendRequestDecisionModal(
  props: FriendRequestDecisionModalProps
): JSX.Element {
  const decision = useFriendRequestDecision();
  const moderation = useModeration();
  const profile = createMemo(() =>
    profileFromFriendRequestNotification(props.interaction)
  );
  const title = createMemo(
    () => displayNotification(moderation(), props.interaction).title
  );

  return (
    <ResponsiveSurface
      visible={props.visible}
      onClose={() => {
        if (!decision.pending()) props.onClose();
      }}
      closable={!decision.pending()}
      title={<Trans>Friend request</Trans>}
      presentation="modal"
      size="medium"
    >
      <RequestSummary profile={profile()} title={title()} />
      <ModalFooter>
        <AcceptButton
          interaction={props.interaction}
          actions={props.actions}
          onDone={props.onClose}
          decision={decision}
        />
        <DeclineButton
          interaction={props.interaction}
          actions={props.actions}
          onDone={props.onClose}
          decision={decision}
        />
        <ViewProfileButton
          interaction={props.interaction}
          username={storedText(profile().username)}
          decision={decision}
          onClose={props.onClose}
        />
      </ModalFooter>
    </ResponsiveSurface>
  );
}
