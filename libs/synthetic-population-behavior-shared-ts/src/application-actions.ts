import { Handles } from '@libs/test-ids-shared-ts/handles';
import { dismissDialogOutcome } from '@pkgs/ui-testing-root-shared-ts/dismiss-dialog-outcome';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

export async function openAccount(driver: Driver): Promise<void> {
  if (
    (await driver.get(Handles.accountSignIn).isVisible()) ||
    (await driver.get(Handles.accountSignInMethods).isVisible())
  )
    return;
  await driver.get(Handles.statusCurrentUser).tap();
  await driver.get(Handles.globalMenuAccount).tap({ timeoutMs: 15_000 });
}
export type SyntheticSignIn = {
  readonly email: string;
  readonly takeSignInLink: () => Promise<string | null>;
};

const SIGN_IN_WAIT = { timeoutMs: 30_000 };

async function signInByEmailedLink(
  driver: Driver,
  input: SyntheticSignIn
): Promise<boolean> {
  await driver.get(Handles.accountSignIn).tap();
  await driver.get(Handles.authMethodEmail).tap();
  await driver.get(Handles.authEmailAddress).input(input.email);
  await driver.get(Handles.authEmailRequestLink).tap();
  await driver.get(Handles.authEmailLink).wait('visible', SIGN_IN_WAIT);
  const link = await input.takeSignInLink();
  if (link === null)
    throw new Error('No sign-in link reached the internal inbox');
  await driver.get(Handles.authEmailLink).input(link);
  await driver.get(Handles.authEmailSignIn).tap();
  await driver.get(Handles.authSignInOutcome).wait('visible', SIGN_IN_WAIT);
  return !(await driver.get(Handles.authSignInFailed).isVisible());
}
export async function authenticateThroughUi(
  driver: Driver,
  input: SyntheticSignIn
): Promise<void> {
  await openAccount(driver);
  if (!(await signInByEmailedLink(driver, input))) {
    await driver.get(Handles.authModalClose).tap();
    if (!(await signInByEmailedLink(driver, input)))
      throw new Error('Normal authentication was refused');
  }
  await driver.get(Handles.authSignedInDone).tap();
}
export async function configureUsername(
  driver: Driver,
  username: string
): Promise<void> {
  for (
    let depth = 0;
    depth < 8 && !(await driver.get(Handles.tabProfile).isVisible());
    depth += 1
  )
    await driver.get(Handles.navBack).tap();
  await driver.get(Handles.tabProfile).tap();
  const displayed = driver.get(Handles.profileDisplayUsername);
  if (
    (await displayed.isVisible()) &&
    (await displayed.text()) === `@${username}`
  )
    return;
  await driver.get(Handles.profileEdit).tap();
  await driver.get(Handles.profileEditUsername).tap();
  const input = driver.get(Handles.profileUsernameInput);
  await input.wait('visible', SIGN_IN_WAIT);
  await input.clear();
  await input.input(username);
  await driver.get(Handles.profileUsernameSave).tap();
  await driver.get('toast').expect.text('Saved');
  await driver.get(Handles.profileUsernameCancel).tap();
}
function avatarChoice(avatar: string): {
  readonly style: string;
  readonly seed: string;
} {
  const chosen: unknown = JSON.parse(avatar);
  if (
    typeof chosen !== 'object' ||
    chosen === null ||
    !('style' in chosen) ||
    !('seed' in chosen) ||
    typeof chosen.style !== 'string' ||
    typeof chosen.seed !== 'string'
  )
    throw new Error('The persona has no avatar to choose');
  return { style: chosen.style, seed: chosen.seed };
}
export async function configureAvatar(
  driver: Driver,
  avatar: string
): Promise<void> {
  const chosen = avatarChoice(avatar);
  await driver.get(Handles.profileEditAvatar).tap({ timeoutMs: 15_000 });
  await driver.get(Handles.profileAvatarSeed).wait('visible');
  if ((await driver.get(Handles.profileAvatarSeed).text()) === chosen.seed) {
    await driver.get(Handles.profileAvatarCancel).tap();
    return;
  }
  await driver.get(Handles.profileAvatarStyle).tap();
  await driver.get(Handles.profileAvatarStyleSearch).input(chosen.style);
  await driver.get(Handles.profileAvatarStyleSearch).key('enter');
  await driver.get(Handles.profileAvatarStyleSearch).wait('hidden');
  await driver.get(Handles.profileAvatarSeed).clear();
  await driver.get(Handles.profileAvatarSeed).input(chosen.seed);
  await driver.get(Handles.profileAvatarSave).tap();
  await driver.get('toast').expect.text('Saved');
  await driver.get(Handles.profileAvatarCancel).tap();
}
export async function configureProfile(
  driver: Driver,
  profile: { readonly username: string; readonly avatar: string }
): Promise<void> {
  await configureUsername(driver, profile.username);
  if (!(await driver.get(Handles.profileEditAvatar).isVisible()))
    await driver.get(Handles.profileEdit).tap();
  await configureAvatar(driver, profile.avatar);
}
const GAME_RESULT_CLOSE = 'game-result-close';

/**
 * Closes a finished game's result dialog, which covers the space and the
 * game controls behind it until it is dismissed.
 */
async function closeGameResult(driver: Driver): Promise<void> {
  const close = driver.get(GAME_RESULT_CLOSE);
  if (!(await close.isVisible())) return;
  await close.tap();
  await close.wait('hidden');
}
/** A stopped space stays on screen until its host goes back to Spaces. */
async function leaveStoppedSpace(driver: Driver): Promise<void> {
  const back = driver.get(Handles.spaceStoppedBack);
  await back.wait('visible');
  await back.tap();
}
export async function leaveSpace(driver: Driver): Promise<void> {
  await closeGameResult(driver);
  for (const pair of [
    [Handles.spaceStop, Handles.spaceStopConfirm],
    [Handles.spaceLeave, Handles.spaceLeaveConfirm],
  ] as const) {
    if (!(await driver.get(pair[0]).isVisible())) continue;
    await driver.get(pair[0]).tap();
    await driver.get(pair[1]).tap();
    await driver.get(Handles.spaceMutationDismiss).tap();
    if (pair[0] === Handles.spaceStop) await leaveStoppedSpace(driver);
    return;
  }
}
export async function logOutThroughUi(driver: Driver): Promise<void> {
  await closeGameResult(driver);
  if (await driver.get('multiplayer-stop').isVisible())
    await driver.get('multiplayer-stop').tap();
  await leaveSpace(driver);
  await openAccount(driver);
  await driver.get(Handles.accountSignOut).tap();
  await driver.get(Handles.authSignOutConfirm).tap();
  await driver.get(Handles.accountSignIn).wait('visible');
  await dismissDialogOutcome(
    driver,
    Handles.authSignOutModal,
    Handles.authSignOutDone
  );
}
