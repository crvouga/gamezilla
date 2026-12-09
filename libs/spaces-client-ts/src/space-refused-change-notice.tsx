import {
  RefusedChangeCard,
  RefusedChangeNotice,
  useRefusedChanges,
} from '@libs/app-env-client-ts/refused-change-notice';
import { addSpaceUserMutation } from '@libs/spaces-shared-ts/add-space-user-mutation';
import { leaveSpaceMutation } from '@libs/spaces-shared-ts/leave-space-mutation';
import { removeSpaceUserMutation } from '@libs/spaces-shared-ts/remove-space-user-mutation';
import { renameSpaceMutation } from '@libs/spaces-shared-ts/rename-space-mutation';
import { startSpaceMutation } from '@libs/spaces-shared-ts/start-space-mutation';
import { stopSpaceMutation } from '@libs/spaces-shared-ts/stop-space-mutation';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

const IN_SPACE_CHANGES: readonly string[] = [
  renameSpaceMutation.name,
  stopSpaceMutation.name,
  leaveSpaceMutation.name,
  addSpaceUserMutation.name,
  removeSpaceUserMutation.name,
];

const LOBBY_CHANGES: readonly string[] = [
  startSpaceMutation.name,
  stopSpaceMutation.name,
  leaveSpaceMutation.name,
];

/**
 * A refused change to this space, with its dismiss: the space's shell
 * floats it in its alerts (`ToastStack`), never a row in the body.
 */
export function SpaceRefusedChangeNotice(): JSX.Element {
  const changes = useRefusedChanges(
    (name) => name !== null && IN_SPACE_CHANGES.includes(name)
  );
  return (
    <Show when={changes.refusals()[0]} keyed>
      {(refusal) => (
        <RefusedChangeCard
          refusal={refusal}
          onDismiss={() => changes.dismiss(refusal)}
        />
      )}
    </Show>
  );
}

const TOLD_BY_HOSTING_INVITE: readonly string[] = ['limit_reached'];

/** A refused change that left the person outside a space, on the lobby. */
export function LobbyRefusedChangeNotice(): JSX.Element {
  return (
    <RefusedChangeNotice
      mutations={LOBBY_CHANGES}
      toldElsewhere={TOLD_BY_HOSTING_INVITE}
    />
  );
}
