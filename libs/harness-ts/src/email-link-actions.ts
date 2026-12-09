import { Handles } from '@libs/test-ids-shared-ts/handles';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { actorUi, pollUntil, scenarioAction } from './actor-ui';
import {
  dismissSignedIn,
  openSignInModal,
  signedInToastShown,
} from './auth-actions';
import type { ProductHarness } from './harness';
import { productExtra } from './harness';

const WAIT_MS = 20_000;

export const hostSyntheticUser = scenarioAction({
  name: 'hostSyntheticUser',
  act: (s, actorId: string) => {
    if (productExtra(s).ui.kind !== 'solid-dom')
      throw hostLimit(
        "email sign-in is offered only by a Synthetic User's application host; a browser device runs the app people use"
      );
    if (s.actors.has(actorId))
      throw new Error(`${actorId}'s app is already running`);
    s.harness.hostSyntheticUser(actorId);
    return Promise.resolve();
  },
});

export const requestEmailLink = scenarioAction({
  name: 'requestEmailLink',
  act: async (s, actorId: string, email: string) => {
    const ui = await actorUi(s, actorId);
    await openSignInModal(ui);
    await ui.get(Handles.authMethodEmail).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.authEmailAddress).input(email);
    await ui.get(Handles.authEmailRequestLink).tap();
    await ui.get(Handles.authEmailLink).expect.visible({ timeoutMs: WAIT_MS });
  },
});

export const signInWithEmailLink = scenarioAction({
  name: 'signInWithEmailLink',
  act: async (s, actorId: string, link: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.authEmailLink).input(link);
    await ui.get(Handles.authEmailSignIn).tap();
    const succeeded = await pollUntil(
      s,
      async () => {
        if (await signedInToastShown(ui)) return true;
        if (await ui.get(Handles.authSignInFailed).isVisible()) return false;
        return null;
      },
      { maxMs: WAIT_MS, description: 'the emailed-link sign-in outcome' }
    );
    if (succeeded) await dismissSignedIn(ui);
  },
});

export const changeEmailLinkAddress = scenarioAction({
  name: 'changeEmailLinkAddress',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.authEmailChangeAddress).tap();
    await ui
      .get(Handles.authEmailAddress)
      .expect.visible({ timeoutMs: WAIT_MS });
  },
});

export const startSigningIn = scenarioAction({
  name: 'startSigningIn',
  act: async (s, actorId: string) => {
    await openSignInModal(await actorUi(s, actorId));
  },
});

export const requestEmailLinkOutsideApp = scenarioAction({
  name: 'requestEmailLinkOutsideApp',
  act: async (s, actorId: string, email: string) => {
    await actorUi(s, actorId);
    const env = await s.harness.client(actorId);
    await env.createAuthClient(env.server).requestEmailLink(email);
  },
});

export async function emailSignInOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  if (!(await ui.get(Handles.authModalClose).isVisible()))
    await openSignInModal(ui);
  return ui.get(Handles.authMethodEmail).isVisible();
}

export function requestsLeavingTheSimulation(
  s: ProductHarness
): Promise<readonly string[]> {
  return Promise.resolve(s.harness.unansweredServerRequests());
}

export async function emailLinkRefusalShown(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await actorUi(s, actorId)).get(Handles.authSignInFailed).text();
}
