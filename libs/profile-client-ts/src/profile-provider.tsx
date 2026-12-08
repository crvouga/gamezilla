import { useAfterOpeningReveal } from '@libs/app-env-client-ts/opening-reveal-context';
import { useAuthClientPort } from '@libs/auth-client-ts/auth-client-provider';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { SESSION_EXTERNAL_USER_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { deferredModule } from '@pkgs/async-root-client-ts/deferred-component';
import { createSecureStorageItemOptional } from '@pkgs/secure-storage-root-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import type { JSX } from '@solidjs/web';
import { createEffect, type ParentProps } from 'solid-js';

const PROFILE_ENSURER = deferredModule(() => import('./ensure-profile'));

function ProfileEntityBootstrap(): JSX.Element {
  const myId = useMyId();
  const externalUserItem = createSecureStorageItemOptional(
    SESSION_EXTERNAL_USER_ID_KEY
  );
  const mutationClient = useMutationClient();
  const authClient = useAuthClientPort();
  const afterReveal = useAfterOpeningReveal();

  createEffect(
    () => ({ id: myId(), externalId: externalUserItem.value() }),
    ({ id, externalId }) => {
      if (id.length === 0) return;
      const run = (): void => {
        void PROFILE_ENSURER.load()
          .then(({ ProfileEnsurer }) =>
            new ProfileEnsurer(mutationClient, authClient).ensure(
              typeof externalId === 'string' ? externalId : null
            )
          )
          .catch((error: unknown) => {
            throw new Error('Profile bootstrap failed', { cause: error });
          });
      };
      if (afterReveal === null) run();
      else afterReveal(run);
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
