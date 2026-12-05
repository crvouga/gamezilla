import { partition, restoreActorConnection } from '@libs/harness-ts/actions';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import { signInWithGoogleAsAccount } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { connectionMissing } from '@libs/harness-ts/network-notices';
import { bringToFront, partitioned } from '@libs/harness-ts/observations';
import { grantOperatorPermissions } from '@libs/observatory-actions-harness-ts/operator-access-actions';
import {
  closePersonApp,
  emailOf,
  onlineNowRow,
  openPersonApp,
  openUserObservatory,
  watchEndedShown,
  watchedPlace,
  watchedScreen,
} from '@libs/observatory-actions-harness-ts/user-observatory-actions';
import {
  LIVE_HEARTBEAT_MS,
  LIVE_ONLINE_WINDOW_MS,
  placeOfRoute,
} from '@libs/observatory-shared-ts/live-session';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  givenSyntheticGameChoice,
  startSyntheticActivity,
} from '@libs/synthetic-population-harness-ts/game-choice-actions';
import { present } from '@pkgs/assert-root-shared-ts/present';

export const ALICE_LIST = 'alice';
export const ALICE_WATCH = 'alice:tablet';
const SETTLE_OFFLINE_MS = LIVE_ONLINE_WINDOW_MS + 5_000;
const SETTLE_RETURN_MS = LIVE_HEARTBEAT_MS + 5_000;

const MODEL_PLACES: Record<string, string> = {
  spaces: 'tabs',
  profile: 'tabs',
  notifications: 'tabs',
  space: 'game',
  settings: 'Settings',
  'people-search': 'people search',
  'sign-in-methods': 'sign-in methods',
};
const SHOWN_PLACES: Record<string, string> = {
  Spaces: 'tabs',
  Profile: 'tabs',
  Notifications: 'tabs',
  'In a space': 'game',
  Settings: 'Settings',
  'People search': 'people search',
  'Sign-in methods': 'sign-in methods',
};

export function deviceOf(who: string): string {
  return who.toLowerCase();
}

export const givenUserObservatory = scenarioAction({
  name: 'givenUserObservatory',
  act: async (s, game: string) => {
    await Promise.resolve(givenSyntheticGameChoice.act(s, 'Cedar'));
    await Promise.resolve(startSyntheticActivity.act(s, game));
    await Promise.resolve(openPersonApp.act(s, 'bob'));
    await Promise.resolve(openPersonApp.act(s, ALICE_LIST));
    await Promise.resolve(
      grantOperatorPermissions.act(s, ALICE_LIST, [
        PERMISSION.observatoryView,
        PERMISSION.observatoryWatch,
      ])
    );
    await Promise.resolve(
      signInWithGoogleAsAccount.act(s, ALICE_WATCH, ALICE_LIST)
    );
    await Promise.resolve(openUserObservatory.act(s, ALICE_LIST));
  },
});

export const reopenLiveApp = scenarioAction({
  name: 'reopenLiveApp',
  act: async (s, who: string) => {
    await Promise.resolve(openPersonApp.act(s, deviceOf(who)));
  },
});

export const loseLiveConnection = scenarioAction({
  name: 'loseLiveConnection',
  act: async (s, who: string) => {
    const device = deviceOf(who);
    if (s.actors.has(device)) await Promise.resolve(partition.act(s, device));
    await s.session.advanceTime(SETTLE_OFFLINE_MS);
    await s.session.waitForIdle();
  },
});

export const restoreLiveConnection = scenarioAction({
  name: 'restoreLiveConnection',
  act: async (s, who: string) => {
    const device = deviceOf(who);
    if (s.actors.has(device))
      await Promise.resolve(restoreActorConnection.act(s, device));
    await s.session.advanceTime(SETTLE_RETURN_MS);
    await s.session.waitForIdle();
  },
});

export const setAliceLiveConnection = scenarioAction({
  name: 'setAliceLiveConnection',
  act: async (s, online: boolean) => {
    for (const device of [ALICE_LIST, ALICE_WATCH])
      await Promise.resolve(
        online
          ? restoreActorConnection.act(s, device)
          : partition.act(s, device)
      );
    await s.session.waitForIdle();
  },
});

export const closeLiveApp = scenarioAction({
  name: 'closeLiveApp',
  act: async (s, who: string) => {
    await Promise.resolve(closePersonApp.act(s, deviceOf(who)));
  },
});

export const continueSyntheticActivity = scenarioAction({
  name: 'continueSyntheticActivity',
  act: async (s, game: string) => {
    const path = await present(
      s.actors.get('cedar'),
      "s.actors.get('cedar')"
    ).currentPath();
    if (placeOfRoute(path) !== 'space')
      await Promise.resolve(startSyntheticActivity.act(s, game));
  },
});

function connected(s: ProductHarness, device: string): boolean {
  return (
    s.actors.has(device) &&
    !partitioned(s).some((pair) => pair.split('|').includes(device))
  );
}

async function placeOnDevice(
  s: ProductHarness,
  device: string
): Promise<string | null> {
  if (!s.actors.has(device)) return null;
  const route = placeOfRoute(
    await present(s.actors.get(device), 's.actors.get(device)').currentPath()
  );
  return MODEL_PLACES[route] ?? route;
}

async function watchedOnTablet(s: ProductHarness) {
  if (!s.actors.has(ALICE_WATCH)) return { watching: '', placeShown: '' };
  const place = await watchedPlace(s, ALICE_WATCH);
  if (place === null) return { watching: '', placeShown: '' };
  const title = await (await actorUi(s, ALICE_WATCH))
    .get('live-watch-kind')
    .text();
  const shown =
    Object.entries(SHOWN_PLACES).find(([label]) =>
      place.includes(label)
    )?.[1] ?? place;
  return {
    watching: title?.includes('Synthetic User') ? 'Cedar' : 'Bob',
    placeShown: shown,
  };
}

export async function observeUserObservatory(
  s: ProductHarness,
  searched: string
) {
  const people = ['Bob', 'Cedar'];
  const listShown: string[] = [];
  const places: Record<string, string> = {};
  for (const who of people) {
    if ((await onlineNowRow(s, ALICE_LIST, who)) !== null) listShown.push(who);
    const place = await placeOnDevice(s, deviceOf(who));
    if (place !== null) places[who] = place;
  }
  const showing = await shownKinds(s);
  const watch = await watchedOnTablet(s);
  const tablet = s.actors.has(ALICE_WATCH);
  const screen = tablet ? await watchedScreen(s, ALICE_WATCH) : null;
  const ended = tablet && (await watchEndedShown(s, ALICE_WATCH));
  const email = await emailOf(s, 'bob');
  const leaked =
    screen !== null &&
    (screen.includes(email) ||
      (searched.length > 0 && screen.toLowerCase().includes(searched)));
  await bringToFront(s, ALICE_LIST);
  return {
    onlineNow: people.filter((who) => connected(s, deviceOf(who))),
    listShown,
    showing,
    places,
    watching: watch.watching,
    placeShown: watch.placeShown,
    privateDetailsShown: leaked,
    ended,
    connectionAvailable: !(await connectionMissing(s, ALICE_LIST)),
  };
}

async function shownKinds(s: ProductHarness): Promise<string[]> {
  await bringToFront(s, ALICE_LIST);
  const ui = await actorUi(s, ALICE_LIST);
  const chosen = async (key: string) =>
    (await ui.get(`online-now-filter-${key}`).attribute('aria-checked')) ===
    'true';
  if (await chosen('people')) return ['people'];
  if (await chosen('synthetic')) return ['Synthetic Users'];
  return ['people', 'Synthetic Users'];
}
