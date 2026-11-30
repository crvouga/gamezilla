import {
  actorPage,
  keyboardElement,
  keyboardPlace,
  keyboardToStart,
  placeOf,
} from '@libs/harness-ts/actor-page';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { accessibleName } from '@pkgs/a11y-shared-ts/accessible-name';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import {
  controlsIn,
  describeControl,
  keyboardStops,
} from '@pkgs/a11y-shared-ts/controls';
import { roleOf } from '@pkgs/a11y-shared-ts/roles';
import { isHiddenFromAt } from '@pkgs/a11y-shared-ts/visibility';
import { useKeyboard } from './people';

export const listenToApp = scenarioAction({
  name: 'listenToApp',
  act: async (s, actorId: string) => {
    await actorPage(s, actorId);
  },
});

export const useKeyboardAlone = scenarioAction({
  name: 'useKeyboardAlone',
  act: async (s, actorId: string) => {
    const page = await actorPage(s, actorId);
    useKeyboard(s, actorId);
    keyboardToStart(page);
  },
});

export type Heard = {
  readonly controls: readonly string[];
  readonly problems: readonly string[];
};

export async function pageHeard(
  s: ProductHarness,
  actorId: string
): Promise<Heard> {
  const page = await actorPage(s, actorId);
  return {
    controls: controlsIn(page).map(describeControl),
    problems: auditTree(page).map(formatFailure),
  };
}

export type PictureHeard = { readonly role: string; readonly name: string };

function heardAs(element: Element): PictureHeard {
  return { role: roleOf(element) ?? 'none', name: accessibleName(element) };
}

export async function profilePictureHeard(
  s: ProductHarness,
  actorId: string
): Promise<PictureHeard | null> {
  const page = await actorPage(s, actorId);
  const avatar = page.querySelector(
    '[data-screen="profile"] [data-component="ScreenBody"] [data-component="Avatar"]'
  );
  if (avatar === null) return null;
  const around = avatar.closest('[role="img"]');
  if (around !== null && !isHiddenFromAt(around)) return heardAs(around);
  const pictures = [avatar, ...Array.from(avatar.querySelectorAll('*'))];
  const heard = pictures.find(
    (element) => roleOf(element) === 'img' && !isHiddenFromAt(element)
  );
  return heardAs(heard ?? avatar.querySelector('img') ?? avatar);
}

export async function keyboardScreen(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const page = await actorPage(s, actorId);
  const element = keyboardElement(page);
  return element?.closest('[data-screen]')?.getAttribute('data-screen') ?? null;
}

export async function keyboardIsOn(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return keyboardPlace(await actorPage(s, actorId));
}

export async function keyboardStopsShown(
  s: ProductHarness,
  actorId: string
): Promise<readonly string[]> {
  return keyboardStops(await actorPage(s, actorId)).map(placeOf);
}
