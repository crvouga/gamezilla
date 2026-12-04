import { claimUsernameMutation } from '@libs/profile-shared-ts/claim-username-mutation';
import type { ProfileRow } from '@libs/profile-shared-ts/profile-row-sql';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import { ProfileHandleScreenView } from './profile-handle-screen-view';
import { useMyProfileId } from './public-use-my-profile-id';
import { useProfileRow } from './public-use-profile-row';
import { useLeaveProfileEditor } from './use-leave-profile-editor';
import { useStandInName } from './use-stand-in-name';
import { useUsernameChange } from './use-username-change';

function useSyncedUsername(row: Accessor<ProfileRow | null>) {
  const [value, setValue] = createSignal('');
  const lastPersistedRef: { current: string | null } = { current: null };

  createEffect(
    () => row(),
    (current) => {
      if (current === null) return;
      const persisted =
        typeof current.username === 'string' ? current.username : '';
      const prev = lastPersistedRef.current;
      if (prev === null) {
        setValue((draft) => (draft === '' ? persisted : draft));
        lastPersistedRef.current = persisted;
        return;
      }
      if (persisted !== prev) {
        setValue((draft) => (draft === prev ? persisted : draft));
        lastPersistedRef.current = persisted;
      }
    }
  );

  return [value, setValue] as const;
}

/** `/profile/handle`: wires `ProfileHandleScreenView` to the claim-username mutation. */
export function ProfileHandleScreen(): JSX.Element {
  const leave = useLeaveProfileEditor();
  const profileId = useMyProfileId();
  const { row } = useProfileRow(profileId);
  const [value, setValue] = useSyncedUsername(row);
  const standInName = useStandInName(row);
  const usernameChange = useUsernameChange();
  const mutationClient = useMutationClient();
  const [lastError, setLastError] = createSignal<{
    readonly code: string;
  } | null>(null);

  const save = async () => {
    const id = profileId();
    if (id === null) return;
    setLastError(null);
    const result = await mutationClient.mutate(claimUsernameMutation, {
      username: value(),
    });
    if (!result.ok) {
      const failure = result.failures[0];
      if (failure !== undefined) {
        setLastError(failure);
        throw new Error(failure.message);
      }
      throw new Error("Couldn't save");
    }
  };

  return (
    <ProfileHandleScreenView
      value={value()}
      standInName={standInName()}
      saveError={lastError()}
      canSave={profileId() !== null}
      usernameChange={usernameChange()}
      onValueChange={setValue}
      onSave={save}
      onCancel={leave}
    />
  );
}
