import { restartApp, spawnActor } from '@libs/harness-ts/actions';
import {
  actorUi,
  ensureActor,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { type ProductHarness, productExtra } from '@libs/harness-ts/harness';
import { openSettings } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { appScreenPaths } from '@libs/runtime-harness-ts/app-screen-paths';
import { setWorkOfflineFromCurrentPlace } from '@libs/runtime-harness-ts/app-settings';
import { harnessJourneyBrowser } from '@libs/runtime-harness-ts/harness-journey-browser';
import { confirmSignedIn } from '@libs/runtime-harness-ts/journey-gestures';
import type {
  JourneyAccess,
  JourneyBrowser,
  JourneyGestures,
  JourneyHost,
  OpeningResult,
} from '@libs/runtime-harness-ts/journey-types';
import { spaceLinkFromLocation } from '@libs/runtime-harness-ts/journey-types';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { harnessJourneyPeerDevice } from './journey-peer-device';

const HOST = 'alice';
const GUEST = 'guest';

const journeyGestures = scenarioAction({
  name: 'journeyGestures',
  act: async (s, actorId: string, _name: string, gestures: JourneyGestures) => {
    await gestures(await actorUi(s, actorId));
  },
});

const focusActor = scenarioAction({
  name: 'focusActor',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get('harness-focus-probe').expect.hidden({ timeoutMs: 1 });
  },
});

const openActorLink = scenarioAction({
  name: 'openActorLink',
  act: async (s, actorId: string, link: string) => {
    await ensureActor(s, actorId);
    const actor = s.actors.get(actorId);
    if (actor === undefined) throw new Error(`${actorId} has no app`);
    await actor.openLink(link);
    await s.session.waitForIdle();
    await actor.ui.get('harness-focus-probe').expect.hidden({ timeoutMs: 1 });
  },
});

async function actorSpaceLink(
  s: ProductHarness,
  actorId: string
): Promise<string> {
  const actor = s.actors.get(actorId);
  if (actor === undefined) throw new Error(`${actorId} has no app open`);
  return spaceLinkFromLocation(await actor.currentPath());
}

type HostState = { browser: JourneyBrowser | null; guestId: string };
type HarnessJourneyWorld = Pick<HarnessWorld, 's'>;

async function readBrowser(
  w: HarnessJourneyWorld,
  state: HostState
): Promise<void> {
  state.browser = await w.s.read((s) =>
    harnessJourneyBrowser({
      http: productExtra(s).http,
      navigation: s.actors.get(HOST)?.browser,
    })
  );
}

async function actOnHost(
  w: HarnessJourneyWorld,
  name: string,
  gestures: JourneyGestures
): Promise<void> {
  await w.s.apply(focusActor, HOST);
  await w.s.apply(journeyGestures, HOST, name, gestures);
}

async function actOnGuest(
  w: HarnessJourneyWorld,
  state: HostState,
  name: string,
  gestures: JourneyGestures
): Promise<void> {
  await w.s.apply(focusActor, state.guestId);
  await w.s.apply(journeyGestures, state.guestId, name, gestures);
}

async function openHost(
  w: HarnessJourneyWorld,
  state: HostState,
  access: JourneyAccess
): Promise<void> {
  if (access === 'anonymous') {
    await w.s.apply(spawnActor, HOST);
    await readBrowser(w, state);
    return;
  }
  await w.s.apply(signInWithGoogle, HOST);
  await actOnHost(w, 'confirmSignedIn', confirmSignedIn);
  await readBrowser(w, state);
}

async function openHostSettings(
  w: HarnessJourneyWorld
): Promise<OpeningResult> {
  const returning = await w.s.read((s) => s.actors.has(HOST));
  if (returning) await w.s.apply(restartApp, HOST);
  else await w.s.apply(spawnActor, HOST);
  await w.s.apply(openSettings, HOST);
  const settingsVisible = await w.s.read(async (s) =>
    (await actorUi(s, HOST)).get(Handles.settingsSound).isVisible()
  );
  return { kind: 'simulated', settingsVisible };
}

async function openGuestDevice(
  w: HarnessJourneyWorld,
  access: JourneyAccess
): Promise<void> {
  await w.s.apply(
    access === 'signed-in' ? signInWithGoogle : spawnActor,
    GUEST
  );
  await w.s.apply(focusActor, GUEST);
  if (access === 'signed-in')
    await w.s.apply(journeyGestures, GUEST, 'confirmSignedIn', confirmSignedIn);
}

async function reopenHost(
  w: HarnessJourneyWorld,
  state: HostState
): Promise<void> {
  await w.s.apply(restartApp, HOST);
  await readBrowser(w, state);
}

export function harnessJourneyHost(w: HarnessJourneyWorld): JourneyHost {
  const state: HostState = { browser: null, guestId: GUEST };
  const act: JourneyHost['act'] = (name, gestures) =>
    actOnHost(w, name, gestures);
  const actAsGuest: JourneyHost['actAsGuest'] = (name, gestures) =>
    actOnGuest(w, state, name, gestures);
  return {
    runId: 'harness',
    now: () => w.s.read((s) => s.session.ports.clock.now()),
    elapse: (milliseconds) => w.s.advanceTime(milliseconds),
    get browser() {
      return state.browser;
    },
    showsPuzzleAnswers: true,
    open: (access) => openHost(w, state, access),
    openAndChooseSettings: () => openHostSettings(w),
    reopenEachScreen: async () => ({
      kind: 'simulated',
      screens: appScreenPaths(),
    }),
    act,
    peerDevice: harnessJourneyPeerDevice(w, {
      current: () => state.guestId,
      select: (id) => {
        state.guestId = id;
      },
      account: GUEST,
      act: actAsGuest,
    }),
    openPeer: (access) => openGuestDevice(w, access),
    actAsGuest,
    spaceLink: () => w.s.read(actorSpaceLink, HOST),
    openLink: (link) => w.s.apply(openActorLink, HOST, link),
    openGuest: (link) => w.s.apply(openActorLink, state.guestId, link),
    offline: async () => {
      await w.s.apply(setWorkOfflineFromCurrentPlace, HOST, true);
      await w.s.advanceTime(1000);
    },
    online: () => w.s.apply(setWorkOfflineFromCurrentPlace, HOST, false),
    reopen: () => reopenHost(w, state),
    defer: () => undefined,
    settle: () => undefined,
  };
}
