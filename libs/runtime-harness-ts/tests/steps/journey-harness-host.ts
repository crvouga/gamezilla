import {
  partition,
  restartApp,
  restoreActorConnection,
  spawnActor,
} from '@libs/harness-ts/actions';
import {
  actorUi,
  ensureActor,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { expectShellShown } from '@libs/harness-ts/driver-gestures';
import { type ProductHarness, productExtra } from '@libs/harness-ts/harness';
import { openSettings } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { appScreenPaths } from '@libs/runtime-harness-ts/app-screen-paths';
import { harnessJourneyBrowser } from '@libs/runtime-harness-ts/harness-journey-browser';
import { confirmSignedIn } from '@libs/runtime-harness-ts/journey-gestures';
import type {
  JourneyAccess,
  JourneyBrowser,
  JourneyGestures,
  JourneyHost,
  OpeningResult,
  ScreensOpening,
  SimulatedScreenOpening,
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
    await ui.activate?.();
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
    await expectShellShown(actor.ui, 15_000);
    await actor.ui
      .get(Handles.bootLoading)
      .expect.hidden({ timeoutMs: 15_000 });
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
  const startedAt = await w.s.read((s) => s.session.ports.clock.now());
  if (returning) await w.s.apply(restartApp, HOST);
  else await w.s.apply(spawnActor, HOST);
  const spinnerShown = await w.s.read(async (s) =>
    (await actorUi(s, HOST)).get(Handles.bootLoading).isVisible()
  );
  await w.s.apply(openSettings, HOST);
  const settingsAtMs =
    (await w.s.read((s) => s.session.ports.clock.now())) - startedAt;
  const settingsVisible = await w.s.read(async (s) =>
    (await actorUi(s, HOST)).get(Handles.settingsSound).isVisible()
  );
  return { kind: 'simulated', settingsVisible, spinnerShown, settingsAtMs };
}

async function reopenHostScreens(
  w: HarnessJourneyWorld
): Promise<ScreensOpening> {
  const paths = appScreenPaths();
  const screens: SimulatedScreenOpening[] = [];
  for (const path of paths) {
    try {
      await w.s.apply(openActorLink, HOST, path);
    } catch (err) {
      throw new Error(`reopenHostScreens failed on ${path}`, { cause: err });
    }
    const settled = await w.s.read(async (s) => {
      const ui = await actorUi(s, HOST);
      return !(await ui.get(Handles.bootLoading).isVisible());
    });
    screens.push({ path, settled });
  }
  return { kind: 'simulated', screens };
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

const harnessRunSequence = { next: 0 };

export function harnessJourneyHost(w: HarnessJourneyWorld): JourneyHost {
  harnessRunSequence.next += 1;
  const runId = `harness-${harnessRunSequence.next}`;
  const state: HostState = { browser: null, guestId: GUEST };
  const act: JourneyHost['act'] = (name, gestures) =>
    actOnHost(w, name, gestures);
  const actAsGuest: JourneyHost['actAsGuest'] = (name, gestures) =>
    actOnGuest(w, state, name, gestures);
  return {
    runId,
    now: () => w.s.read((s) => s.session.ports.clock.now()),
    elapse: (milliseconds) => w.s.advanceTime(milliseconds),
    get browser() {
      return state.browser;
    },
    showsPuzzleAnswers: true,
    open: (access) => openHost(w, state, access),
    openAndChooseSettings: () => openHostSettings(w),
    reopenEachScreen: () => reopenHostScreens(w),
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
      await w.s.apply(partition, HOST);
      await w.s.advanceTime(1000);
    },
    online: async () => {
      await w.s.apply(restoreActorConnection, HOST);
      await w.s.advanceTime(100);
    },
    reopen: () => reopenHost(w, state),
    defer: () => undefined,
    settle: () => undefined,
  };
}
