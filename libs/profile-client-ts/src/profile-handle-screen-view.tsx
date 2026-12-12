import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from '@libs/profile-shared-ts/username';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { FormScreen } from '@pkgs/ui-root-client-ts/form-screen';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createMemo, createUniqueId } from 'solid-js';
import {
  type UsernameChange,
  UsernameChangeFeedbackView,
} from './username-change-feedback-view';
import { useUsernameErrorText } from './username-error-label';

export type ProfileHandleScreenViewProps = {
  /** The username draft in the field. */
  readonly value: string;
  /** The alias others see while the saved username is no longer allowed. */
  readonly standInName: string | null;
  /** Why the last save was refused (its server code), or null. */
  readonly saveError: { readonly code: string } | null;
  /** False until the session has a profile to save to. */
  readonly canSave: boolean;
  /** The last username change, while it is shared or after it was refused. */
  readonly usernameChange: UsernameChange | null;
  readonly onValueChange: (value: string) => void;
  /** Saves the draft; rejects when the change is refused. */
  readonly onSave: () => Promise<void>;
  readonly onCancel: () => void;
};

function useUsernameHints(props: ProfileHandleScreenViewProps) {
  const { t } = useLingui();
  const moderation = useModeration();
  const helperText = createMemo(() => {
    const alias = props.standInName;
    if (alias === null) return undefined;
    return t`Other people see you as ${alias} until you choose a new username`;
  });
  const error = createMemo(() => {
    if (
      moderation().checkWrite('username', props.value.trim().toLowerCase())
        .allowed
    )
      return undefined;
    const alias = props.standInName;
    return alias === null
      ? t`That username is not allowed`
      : t`That username is not allowed. Other people see you as ${alias} until you choose a new username`;
  });
  return { error, helperText };
}

type UsernameHints = ReturnType<typeof useUsernameHints>;

type UsernameCardProps = Pick<
  ProfileHandleScreenViewProps,
  'value' | 'onValueChange' | 'usernameChange'
> & {
  readonly hints: UsernameHints;
};

function UsernameCard(props: UsernameCardProps): JSX.Element {
  const { t } = useLingui();
  const rulesId = createUniqueId();
  return (
    <Card>
      <StackVertical gap="sm">
        <TextInput
          label={<Trans>Username</Trans>}
          aria-label={t`Username`}
          aria-describedby={rulesId}
          startAdornment={<Text tone="secondary">@</Text>}
          value={props.value}
          onChangeText={(value) => props.onValueChange(value)}
          error={props.hints.error()}
          helperText={props.hints.helperText()}
          placeholder={t`your_handle`}
          autocapitalize="none"
          autocorrect="off"
          dataSet={{ testid: Handles.profileUsernameInput }}
        />
        <P id={rulesId} variant="caption" testId="profile-username-rules">
          <Trans>
            {USERNAME_MIN_LENGTH} to {USERNAME_MAX_LENGTH} letters, numbers or
            _. Saved in lowercase.
          </Trans>
        </P>
      </StackVertical>
      <UsernameChangeFeedbackView change={props.usernameChange} />
    </Card>
  );
}

/**
 * `/profile/handle`, presentational: the username field with its rules,
 * as-you-type moderation, Save / Cancel and the last change's outcome.
 * `ProfileHandleScreen` wires the draft and the save mutation.
 */
export function ProfileHandleScreenView(
  props: ProfileHandleScreenViewProps
): JSX.Element {
  const hints = useUsernameHints(props);
  const { t } = useLingui();
  const errorText = useUsernameErrorText();
  return (
    <FormScreen
      screenId="profile-handle"
      width="prose"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Edit profile</Trans>, href: '/profile/edit' },
        { name: <Trans>Username</Trans> },
      ]}
      cancel={{
        label: <Trans>Cancel</Trans>,
        onClick: () => props.onCancel(),
        dataSet: { testid: Handles.profileUsernameCancel },
      }}
      submit={{
        label: <Trans>Save</Trans>,
        loadingLabel: <Trans>Saving…</Trans>,
        successLabel: t`Saved`,
        get errorLabel() {
          return errorText(props.saveError);
        },
        operation: () => props.onSave(),
        get disabled() {
          return !props.canSave;
        },
        dataSet: { testid: Handles.profileUsernameSave },
      }}
    >
      <UsernameCard
        value={props.value}
        onValueChange={props.onValueChange}
        usernameChange={props.usernameChange}
        hints={hints}
      />
    </FormScreen>
  );
}
