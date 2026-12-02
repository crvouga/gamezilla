import type { FriendProfile } from '@libs/friends-shared-ts/friends-types';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { displayNotification } from '@libs/notifications-client-ts/notification-display';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import type { NotificationCardActions } from '@libs/notifications-shared-ts/notification-action';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useOptionalSoundEngine } from '@pkgs/sounds-client-ts/solid';
import type { SoundId } from '@pkgs/sounds-shared-ts/sound-id';
import { isSoundId, Sounds } from '@pkgs/sounds-shared-ts/sound-id';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ModalBody, ModalFooter } from '@pkgs/ui-root-client-ts/modal-parts';
import type { MutationStateTransition } from '@pkgs/ui-root-client-ts/mutation-lifecycle';
import { useConfirmNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { createMemo, Show, untrack } from 'solid-js';
import { FriendProfileAvatar } from './friend-profile-avatar';
import { profileFromFriendRequestNotification } from './friend-request-notification-profile';
import { useFriendRequestDecision } from './use-friend-request-decision';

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

function useDecisionSounds(
  successSound: () => SoundId | undefined
): (transition: MutationStateTransition) => void {
  const engine = useOptionalSoundEngine();
  return (transition) => {
    const current = untrack(() => engine?.());
    if (current === undefined) return;
    if (transition.to === 'success') {
      current.play(untrack(successSound) ?? Sounds.feedback.success);
    } else if (transition.to === 'error') {
      current.play(Sounds.feedback.error);
    }
  };
}

function AcceptButton(props: {
  interaction: Notification;
  actions: NotificationCardActions;
  onDone: () => void;
  decision: ReturnType<typeof useFriendRequestDecision>;
}): JSX.Element {
  const { t } = useLingui();
  const accept = createMemo(() => findAction(props.interaction, 'accept'));
  const successSound = (): SoundId | undefined => {
    const action = accept();
    return action?.soundKey !== undefined && isSoundId(action.soundKey)
      ? action.soundKey
      : undefined;
  };
  const onPhaseChange = useDecisionSounds(successSound);
  const username = createMemo(() => usernameFrom(props.interaction));
  const onAnswer = async (): Promise<void> => {
    await props.actions.performAction(props.interaction.id, 'accept');
    props.onDone();
  };
  const mutation = useMutationButton({
    operation: () => props.decision.run(onAnswer),
    get disabled() {
      return props.decision.pending();
    },
    get labels() {
      return {
        idle: accept()?.label ?? t`Accept`,
        loading: t`Accepting…`,
        success: t`Accepted`,
        error: t`Couldn't accept`,
      };
    },
    successHoldMs: 0,
    onPhaseChange,
  });
  return (
    <Button
      {...mutation.buttonProps}
      errorLabel={mutation.error()?.message ?? t`Couldn't accept`}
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
  decision: ReturnType<typeof useFriendRequestDecision>;
}): JSX.Element {
  const { t } = useLingui();
  const decline = createMemo(() => findAction(props.interaction, 'decline'));
  const username = createMemo(() => usernameFrom(props.interaction));
  const onPhaseChange = useDecisionSounds(() => undefined);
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
        success: t`Declined`,
        error: t`Couldn't decline`,
      };
    },
    successHoldMs: 0,
    onPhaseChange,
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
  decision: ReturnType<typeof useFriendRequestDecision>;
  username: string;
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
        if (props.interaction.deepLink === undefined) return;
        router.push({
          pathname: props.interaction.deepLink.path,
          ...(props.interaction.deepLink.params !== undefined
            ? {
                params: props.interaction.deepLink.params,
              }
            : {}),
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

function DecisionSummary(props: {
  profile: FriendProfile;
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
      <DecisionSummary profile={profile()} title={title()} />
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
          decision={decision}
          username={profile().username}
          onClose={props.onClose}
        />
      </ModalFooter>
    </ResponsiveSurface>
  );
}
