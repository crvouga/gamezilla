import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

import { actorUi, pollUntil, scenarioAction } from './actor-ui';
import { reachAccountMenu } from './driver-gestures';
import type { ProductHarness } from './harness';
import type { AppleAccountKind } from './identity';
import { actorAppleEmail, actorEmail } from './identity';
import { completeProviderSignIn } from './provider-walk';

const WAIT_MS = 15_000;

async function onAccountScreen(ui: Driver): Promise<boolean> {
  return (
    (await ui.get(Handles.accountSignInMethods).isVisible()) ||
    (await ui.get(Handles.accountSignIn).isVisible())
  );
}

export async function openAccountScreen(
  s: ProductHarness,
  ui: Driver
): Promise<void> {
  if (await onAccountScreen(ui)) return;
  await (await reachAccountMenu(ui, WAIT_MS)).tap({ timeoutMs: WAIT_MS });
  await ui.get(Handles.globalMenuAccount).tap({ timeoutMs: WAIT_MS });
  await pollUntil(s, async () => ((await onAccountScreen(ui)) ? true : null), {
    maxMs: WAIT_MS,
    description: 'the account screen',
  });
}

export const showAccountScreen = scenarioAction({
  name: 'showAccountScreen',
  act: async (s, actorId: string) => {
    await openAccountScreen(s, await actorUi(s, actorId));
  },
});

const SESSION_NOTICE_MS = 180_000;

export const awaitSignedOutScreen = scenarioAction({
  name: 'awaitSignedOutScreen',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await openAccountScreen(s, ui);
    await pollUntil(
      s,
      async () =>
        (await ui.get(Handles.accountSignIn).isVisible()) ? true : null,
      {
        maxMs: SESSION_NOTICE_MS,
        description: 'the account screen offers Sign in',
      }
    );
  },
});

export type ConnectOptions = {
  readonly account?: AppleAccountKind;
  readonly hideEmail?: boolean;
  readonly asActor?: string;
};

function connectEmail(
  s: ProductHarness,
  actorId: string,
  provider: OauthProviderId,
  options: ConnectOptions
): string {
  const who = options.asActor ?? actorId;
  return provider === 'apple'
    ? actorAppleEmail(s, who, options.account ?? 'icloud')
    : actorEmail(s, who);
}

export const connectSignInMethod = scenarioAction({
  name: 'connectSignInMethod',
  act: async (
    s,
    actorId: string,
    provider: OauthProviderId,
    options: ConnectOptions = {}
  ) => {
    const ui = await actorUi(s, actorId);
    await openAccountScreen(s, ui);
    await ui
      .get(Handles.accountLinkProvider(provider))
      .tap({ timeoutMs: WAIT_MS });
    const isExternalOpen = async () => {
      const actor = s.actors.get(actorId);
      return actor !== undefined
        ? await actor.externalPage.isOpen()
        : s.harness.browser(actorId).tab() !== null;
    };
    await pollUntil(s, async () => ((await isExternalOpen()) ? true : null), {
      maxMs: WAIT_MS,
      description: `the ${provider} window`,
    });
    await completeProviderSignIn({
      s,
      ui,
      actorId,
      answers: {
        provider,
        email: connectEmail(s, actorId, provider, options),
        emailChoice: options.hideEmail === true ? 'hide' : 'share',
      },
      done: async () => !(await isExternalOpen()),
    });
  },
});

export const removeSignInMethod = scenarioAction({
  name: 'removeSignInMethod',
  act: async (s, actorId: string, provider: OauthProviderId) => {
    const ui = await actorUi(s, actorId);
    await openAccountScreen(s, ui);
    await ui
      .get(Handles.accountUnlinkProvider(provider))
      .tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.accountUnlinkConfirm).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.accountUnlinkDone).tap({ timeoutMs: WAIT_MS });
  },
});

export const signOutEverywhere = scenarioAction({
  name: 'signOutEverywhere',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await openAccountScreen(s, ui);
    await ui.get(Handles.accountSignOutEverywhere).tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.accountSignOutEverywhereConfirm)
      .tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.accountSignIn).expect.visible({ timeoutMs: WAIT_MS });
    const done = ui.get(Handles.accountSignOutEverywhereDone);
    if (await done.isVisible()) await done.tap({ timeoutMs: WAIT_MS });
  },
});

export const tryRemoveSignInMethod = scenarioAction({
  name: 'tryRemoveSignInMethod',
  act: async (s, actorId: string, provider: OauthProviderId) => {
    const ui = await actorUi(s, actorId);
    await openAccountScreen(s, ui);
    await ui
      .get(Handles.accountUnlinkProvider(provider))
      .tap({ timeoutMs: WAIT_MS });
    const confirm = ui.get(Handles.accountUnlinkConfirm);
    const asked = await pollUntil(
      s,
      async () => ((await confirm.isVisible()) ? true : null),
      { maxMs: 2_000, description: 'the remove confirmation' }
    ).catch(() => false);
    if (asked) await confirm.tap({ timeoutMs: WAIT_MS });
  },
});

const SHOWN_PROVIDERS: readonly OauthProviderId[] = ['apple', 'google'];

export async function signInMethodsShown(
  s: ProductHarness,
  actorId: string
): Promise<string[] | null> {
  const ui = await actorUi(s, actorId);
  try {
    await openAccountScreen(s, ui);
  } catch {
    return null;
  }
  const shown: string[] = [];
  for (const provider of SHOWN_PROVIDERS) {
    if (await ui.get(Handles.accountUnlinkProvider(provider)).isVisible()) {
      shown.push(provider);
    }
  }
  return shown;
}

export async function signedOutShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.accountSignIn).isVisible()) return true;
  try {
    await openAccountScreen(s, ui);
  } catch {
    return false;
  }
  return ui.get(Handles.accountSignIn).isVisible();
}

export async function signInMethodRowText(
  s: ProductHarness,
  actorId: string,
  provider: OauthProviderId
): Promise<string> {
  const ui = await actorUi(s, actorId);
  return (await ui.get(Handles.accountSignInMethod(provider)).text()) ?? '';
}

export async function accountMatchPromptShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.authLinkRequired).isVisible();
}
