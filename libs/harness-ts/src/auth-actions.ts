import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { dismissDialogOutcome } from '@pkgs/ui-testing-root-shared-ts/dismiss-dialog-outcome';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

import type { ActorHarness } from './actor-ui';
import { actorUi, pollUntil, scenarioAction } from './actor-ui';
import {
  expectShellShown,
  reachAccountMenu,
  spaceBarShown,
} from './driver-gestures';
import type { ProductHarness } from './harness';
import type { AppleAccountKind } from './identity';
import {
  accountIdOf,
  actorAppleEmail,
  actorEmail,
  signedInAccountOf,
} from './identity';
import type { ProviderAnswers } from './provider-walk';
import { completeProviderSignIn } from './provider-walk';
import { actorUsername } from './run-scope';

const WAIT_MS = 15_000;

export async function signedInToastShown(
  ui: Pick<Driver, 'get'>
): Promise<boolean> {
  return (
    (await ui.get(Handles.authSignedInDone).isVisible()) &&
    !(await ui.get(Handles.authModalClose).isVisible())
  );
}

async function modalSettled(ui: Pick<Driver, 'get'>): Promise<boolean> {
  if (await signedInToastShown(ui)) return true;
  for (const testId of [Handles.authLinkRequired, Handles.authSignInFailed]) {
    if (await ui.get(testId).isVisible()) return true;
  }
  return false;
}

export async function openSignInModal(ui: Driver): Promise<void> {
  if (!(await ui.get(Handles.accountSignIn).isVisible())) {
    await (await reachAccountMenu(ui, WAIT_MS)).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.globalMenuAccount).tap({ timeoutMs: WAIT_MS });
  }
  await ui.get(Handles.accountSignIn).tap({ timeoutMs: WAIT_MS });
}

export async function dismissSignedIn(ui: Driver): Promise<void> {
  await ui.get(Handles.authSignedInDone).tap({ timeoutMs: WAIT_MS });
  await ui.get(Handles.authModalClose).expect.hidden({ timeoutMs: WAIT_MS });
}

async function providerSignIn(
  s: ProductHarness,
  actorId: string,
  answers: ProviderAnswers
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await openSignInModal(ui);
  const method =
    answers.provider === 'apple'
      ? Handles.authMethodApple
      : Handles.authMethodGoogle;
  await ui.get(method).tap({ timeoutMs: WAIT_MS });
  await completeProviderSignIn({
    s,
    ui,
    actorId,
    answers,
    done: modalSettled,
  });
  if (await signedInToastShown(ui)) {
    await dismissSignedIn(ui);
  }
}

export const slowAccountReady = scenarioAction({
  name: 'slowAccountReady',
  act: (s, actorId: string, delayMs: number) => {
    s.harness.setAccountReadyDelay(actorId, delayMs);
    return Promise.resolve();
  },
});

export const signInWithGoogle = scenarioAction({
  name: 'signInWithGoogle',
  act: async (s, actorId: string) => {
    const signedIn = await signedInAccountOf(s, actorId);
    if (signedIn !== null && signedIn === (await accountIdOf(s, actorId)))
      return;
    await providerSignIn(s, actorId, {
      provider: 'google',
      email: actorEmail(s, actorId),
    });
  },
});

export const claimActorUsername = scenarioAction({
  name: 'claimActorUsername',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await expectShellShown(ui, WAIT_MS);
    for (let step = 0; step < 4; step += 1) {
      if (await ui.get(Handles.profileEdit).isVisible()) break;
      if (await ui.get(Handles.tabProfile).isVisible()) {
        await ui.get(Handles.tabProfile).tap({ timeoutMs: WAIT_MS });
        continue;
      }
      if (await ui.get(Handles.navBack).isVisible()) {
        await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
        continue;
      }
      break;
    }
    const name = actorUsername(s, actorId);
    const username = ui.get(Handles.profileDisplayUsername);
    if (
      (await username.isVisible()) &&
      (await username.text()) === `@${name}`
    ) {
      return;
    }
    if (!(await ui.get(Handles.profileEditUsername).isVisible())) {
      await ui.get(Handles.profileEdit).tap({ timeoutMs: WAIT_MS });
    }
    await ui.get(Handles.profileEditUsername).tap({ timeoutMs: WAIT_MS });
    const input = ui.get(Handles.profileUsernameInput);
    await input.expect.visible({ timeoutMs: WAIT_MS });
    await input.clear();
    await input.input(name);
    await ui.get(Handles.profileUsernameSave).tap({ timeoutMs: WAIT_MS });
    await ui.get('toast').expect.text('Saved');
    await ui.get(Handles.profileUsernameCancel).tap({ timeoutMs: WAIT_MS });
  },
});

async function leaveAccountStack(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  for (let step = 0; step < 4; step += 1) {
    if (await spaceBarShown(ui)) return;
    for (const tab of HOME_TABS) {
      if (await ui.get(tab).isVisible()) return;
    }
    if (!(await ui.get(Handles.navBack).isVisible())) return;
    await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  }
}

function accountIsOffline(s: ProductHarness, actorId: string): boolean {
  if (s.actors.get(actorId)?.network.isOffline() === true) return true;
  return s.session.network
    .partitions()
    .some(([from, to]) => from === actorId || to === actorId);
}

async function ensureGoogleAccount(
  s: ProductHarness,
  accountActorId: string
): Promise<void> {
  if ((await signedInAccountOf(s, accountActorId)) !== null) return;
  if ((await accountIdOf(s, accountActorId)) !== null) return;
  if (accountIsOffline(s, accountActorId)) return;
  await providerSignIn(s, accountActorId, {
    provider: 'google',
    email: actorEmail(s, accountActorId),
  });
  await leaveAccountStack(s, accountActorId);
}

export const signInWithGoogleAsAccount = scenarioAction({
  name: 'signInWithGoogleAsAccount',
  act: async (s, actorId: string, accountActorId: string) => {
    if (actorId !== accountActorId)
      await ensureGoogleAccount(s, accountActorId);
    await providerSignIn(s, actorId, {
      provider: 'google',
      email: actorEmail(s, accountActorId),
    });
  },
});

export const signInWithProviderAs = scenarioAction({
  name: 'signInWithProviderAs',
  act: (s, actorId: string, answers: ProviderAnswers) =>
    providerSignIn(s, actorId, answers),
});

export type AppleSignInOptions = {
  readonly account?: AppleAccountKind;
  readonly hideEmail?: boolean;
};

export const signInWithApple = scenarioAction({
  name: 'signInWithApple',
  act: (s, actorId: string, options: AppleSignInOptions = {}) =>
    providerSignIn(s, actorId, {
      provider: 'apple',
      email: actorAppleEmail(s, actorId, options.account ?? 'gmail'),
      emailChoice: options.hideEmail === true ? 'hide' : 'share',
    }),
});

export const confirmAccountLink = scenarioAction({
  name: 'confirmAccountLink',
  act: async (
    s,
    actorId: string,
    provider: OauthProviderId,
    email?: string
  ) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.authLinkWith(provider)).tap({ timeoutMs: WAIT_MS });
    await completeProviderSignIn({
      s,
      ui,
      actorId,
      answers: {
        provider,
        email:
          email ??
          (provider === 'apple'
            ? actorAppleEmail(s, actorId, 'gmail')
            : actorEmail(s, actorId)),
      },
      done: modalSettled,
    });
    await dismissSignedIn(ui);
  },
});

export const keepSeparateAccount = scenarioAction({
  name: 'keepSeparateAccount',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.authLinkSeparate).tap({ timeoutMs: WAIT_MS });
    await dismissSignedIn(ui);
  },
});

export async function signInAsked(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  try {
    const ui = await actorUi(s, actorId);
    await ui.activate?.();
    return await ui.get(Handles.authMethodGoogle).isVisible();
  } catch {
    return false;
  }
}

export const abandonSignIn = scenarioAction({
  name: 'abandonSignIn',
  act: async (s, actorId: string, provider: OauthProviderId = 'google') => {
    const ui = await actorUi(s, actorId);
    await openSignInModal(ui);
    const method = ui.get(
      provider === 'apple' ? Handles.authMethodApple : Handles.authMethodGoogle
    );
    const offered = await pollUntil(
      s,
      async () => ((await method.isVisible()) ? true : null),
      { maxMs: 2_000, description: 'a sign-in method' }
    ).catch(() => false);
    if (offered) {
      await method.tap({ timeoutMs: WAIT_MS });
      const actor = s.actors.get(actorId);
      if (actor !== undefined) {
        await actor.externalPage.close();
      } else {
        s.harness.browser(actorId).close();
      }
      await ui
        .get(Handles.authSignInFailed)
        .expect.visible({ timeoutMs: WAIT_MS });
    }
    await ui.get(Handles.authModalClose).tap({ timeoutMs: WAIT_MS });
  },
});

export const signOut = scenarioAction({
  name: 'signOut',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.accountSignOut).tap();
    await ui.get(Handles.authSignOutConfirm).tap();
    await ui.get(Handles.accountSignIn).expect.visible({ timeoutMs: WAIT_MS });
    await dismissDialogOutcome(
      ui,
      Handles.authSignOutModal,
      Handles.authSignOutDone,
      { timeoutMs: WAIT_MS }
    );
  },
});

const HOME_TABS = [Handles.tabProfile, Handles.tabHarnessHome] as const;

const TAB_RETURN_PRESSES = 4;

export const returnToTabs = scenarioAction({
  name: 'returnToTabs',
  act: async (s: ActorHarness, actorId: string) => {
    const ui = await actorUi(s, actorId);
    const back = ui.get(Handles.navBack);
    await back.tap();
    let presses = 1;
    await pollUntil(
      s,
      async () => {
        for (const tab of HOME_TABS) {
          if (await ui.get(tab).isVisible()) return true;
        }
        if (presses < TAB_RETURN_PRESSES && (await back.isVisible())) {
          presses += 1;
          await back.tap().catch(() => undefined);
        }
        return null;
      },
      { maxMs: WAIT_MS, description: 'the tab bar', actor: actorId }
    );
  },
});
