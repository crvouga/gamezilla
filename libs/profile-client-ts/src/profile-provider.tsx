import { useAuthClientPort } from '@libs/auth-client-ts/auth-client-provider';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { SESSION_EXTERNAL_USER_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { createSecureStorageItemOptional } from '@pkgs/secure-storage-root-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import type { JSX } from '@solidjs/web';
import { createEffect, type ParentProps } from 'solid-js';

import { ProfileEnsurer } from './ensure-profile';

function ProfileEntityBootstrap(): JSX.Element {
  const myId = useMyId();
  const externalUserItem = createSecureStorageItemOptional(
    SESSION_EXTERNAL_USER_ID_KEY
  );
  const mutationClient = useMutationClient();
  const authClient = useAuthClientPort();

  createEffect(
    () => ({ id: myId(), externalId: externalUserItem.value() }),
    ({ id, externalId }) => {
      if (id.length === 0) return;
      void new ProfileEnsurer(mutationClient, authClient)
        .ensure(typeof externalId === 'string' ? externalId : null)
        .catch((error: unknown) => {
          throw new Error('Profile bootstrap failed', { cause: error });
        });
    }
  );

  return null;
}

/**
 * Mounts {@link ProfileEntityBootstrap}. Responds to identity changes via
 * {@link useMyId}.
 */
export function ProfileProvider(props: ParentProps): JSX.Element {
  return (
    <>
      <ProfileEntityBootstrap />
      {props.children}
    </>
  );
}
