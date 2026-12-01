import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { ModalBody } from '@pkgs/ui-root-client-ts/modal-parts';
import { SocialSignInButton } from '@pkgs/ui-root-client-ts/social-sign-in-button';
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
        <Show
          when={methodsLoading()}
          fallback={
            <Show when={anyMethod()}>
              <P variant="caption">
                <Trans>Choose a sign-in method</Trans>
              </P>
            </Show>
          }
        >
          <LoadingState caption={<Trans>Loading sign-in methods…</Trans>} />
        </Show>

        <ContinueWithEmailButton onClick={props.onContinueWithEmail} />

        <Show
          when={!methodsLoading()}
          fallback={<AbsentWhilePending reason="trailing" />}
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
        </Show>

        <Show
          when={!methodsLoading() && !anyMethod()}
          fallback={<AbsentWhilePending reason="trailing" />}
        >
          <P variant="caption">
            {props.signInUnavailableReason ?? (
              <Trans>Sign-in is not available.</Trans>
            )}
          </P>
        </Show>
      </StackVertical>
    </ModalBody>
  );
}
