import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { ModalBody } from '@pkgs/ui-root-client-ts/modal-parts';
import {
  SocialSignInButton,
  SocialSignInRoom,
} from '@pkgs/ui-root-client-ts/social-sign-in-button';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { ContinueWithEmailButton } from './continue-with-email-button';
import { useSignInCapabilities } from './sign-in-capabilities-context';

export function signInMethodTestId(provider: OauthProviderId): string {
  return provider === 'apple'
    ? Handles.authMethodApple
    : Handles.authMethodGoogle;
}

const HELD_LINE = '\u00a0';

export function SignInModalBody(props: {
  methodsLoading?: boolean | undefined;
  /** Enabled sign-in methods, in display order. */
  providers: readonly OauthProviderId[];
  signInUnavailableReason: string | null;
  onPress: (provider: OauthProviderId) => void;
  onContinueWithEmail: () => void;
}): JSX.Element {
  const capabilities = useSignInCapabilities();
  const methodsLoading = () => props.methodsLoading === true;
  const anyMethod = () => capabilities.email || props.providers.length > 0;

  return (
    <ModalBody>
      <StackVertical self="stretch" gap="sm" paddingTop="xs">
        <P variant="caption">
          <Show when={methodsLoading() || anyMethod()} fallback={HELD_LINE}>
            <Trans>Choose a sign-in method</Trans>
          </Show>
        </P>

        <ContinueWithEmailButton onClick={props.onContinueWithEmail} />

        <SocialSignInRoom waiting={methodsLoading()}>
          <Show
            when={!methodsLoading()}
            fallback={
              <LoadingState
                variant="compact"
                caption={<Trans>Loading sign-in methods…</Trans>}
              />
            }
          >
            <For each={props.providers}>
              {(provider) => (
                <SocialSignInButton
                  provider={provider}
                  action="signIn"
                  onClick={() => props.onPress(provider)}
                  dataSet={{ testid: signInMethodTestId(provider) }}
                />
              )}
            </For>
            <Show when={!anyMethod()}>
              <P variant="caption">
                {props.signInUnavailableReason ?? (
                  <Trans>Sign-in is not available.</Trans>
                )}
              </P>
            </Show>
          </Show>
        </SocialSignInRoom>
      </StackVertical>
    </ModalBody>
  );
}
