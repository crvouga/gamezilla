import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { useAuthClientPort } from '@libs/auth-client-ts/auth-client-provider';
import { SIGN_IN_PENDING_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import {
  parseSignInPending,
  signInReturnHrefFromPending,
} from '@libs/auth-shared-ts/sign-in-pending-parse';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import { SsoCallbackScreenView } from './sso-callback-screen-view';

export default function SsoCallbackRoute(): JSX.Element {
  const env = useOptionalClientEnv();
  const router = useRouter();
  const port = useAuthClientPort();
  const clock = useClock();
  onSettled(() => {
    const raw = env?.secureStorage.peekValue(SIGN_IN_PENDING_KEY) ?? null;
    const target = signInReturnHrefFromPending(
      parseSignInPending(raw, () => clock.now())
    );
    const current = router.currentHref?.();
    const callbackHref =
      current !== undefined && env !== undefined
        ? new URL(current, env.origin()).href
        : undefined;
    void (port.completeHostedAuthRedirect?.(callbackHref) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => router.replace(target));
  });

  return <SsoCallbackScreenView />;
}
