// @io-wall-ok clock timers network
import {
  BROWSER_FAILURE_LAYOUT,
  browserFailureLog,
  browserFailureSummary,
  readBrowserStorageEvidence,
} from '@apps/product-ts/browser-failure-summary';
import { readSyncResponseEvidence } from '@apps/product-ts/browser-network-evidence';
import type { Device, LiveTarget } from '@apps/product-ts/live-browser';
import {
  EVIDENCE_DIR,
  emulateOffline,
  journeyBrowser,
  openDevice,
  readLocation,
  saveEvidence,
} from '@apps/product-ts/live-browser';
import {
  actOnLiveDevice,
  type LiveDevices,
  navigateLiveDevice,
  openGuestDevice,
  requireDevice,
  runLiveCleanups,
} from '@apps/product-ts/live-journey-devices';
import {
  createJourneyBoardCapture,
  createJourneyStepRecorder,
  type JourneyStepRecorder,
} from '@apps/product-ts/live-journey-step-evidence';
import { markLiveDeviceSynthetic } from '@apps/product-ts/live-synthetic-device';
import { measureAppOpening } from '@apps/product-ts/measure-app-opening';
import { measureScreenOpenings } from '@apps/product-ts/measure-screen-openings';
import { prepareCriticalJourneyAccess } from '@apps/product-ts/prepare-critical-journey-access';
import type { EnvFile, EnvOrigins } from '@libs/infra-shared-ts/env-file';
import {
  envOrigins,
  oauthCallbackOrigin,
} from '@libs/infra-shared-ts/env-file';
import { envFile } from '@libs/infra-shared-ts/envs';
import {
  atTabShell,
  confirmSignedIn,
  JOURNEY_WAIT_MS,
} from '@libs/runtime-harness-ts/journey-gestures';
import type {
  JourneyAccess,
  JourneyGestures,
  JourneyHost,
  JourneyWorld,
} from '@libs/runtime-harness-ts/journey-types';
import { spaceLinkFromLocation } from '@libs/runtime-harness-ts/journey-types';
import { requestSyntheticMonitorSignIn } from '@pkgs/auth-inhouse-shared-ts/synthetic-monitor';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import type { ScenarioContext } from '@pkgs/gherkin-shared-ts/registry';
import { setWorld } from '@pkgs/gherkin-shared-ts/registry';
import { withFreshConnections } from '@pkgs/http-client-shared-ts/fresh-connection';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { createNodeFsObjectStore } from '@pkgs/object-store-node-fs-server-ts/impl-node-fs';
import { wallNodeFs } from '@pkgs/object-store-node-fs-server-ts/wall-node-fs';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { liveJourneyPeerDevice } from './live-peer-device';
import { wallWait } from './wall-wait';

const API_PATH_PREFIX = '/api';
const SSO_CALLBACK_PATH = '/sso-callback';
const RUN_ID = wallClock.now().toString(36);

export type LiveWorld = JourneyWorld & {
  readonly hostView: () => Device['view'];
  readonly ctx: ScenarioContext;
  readonly env: EnvFile;
  readonly origins: EnvOrigins;
  readonly http: HttpClient;
  readonly memo: Map<string, unknown>;
  readonly afterwards: (cleanup: () => Promise<void>) => void;
};

export function requireSecret(name: string): string {
  const value = process.env[name]?.trim() ?? '';
  if (value.length === 0) {
    throw new Error(`${name} is missing from the secrets env`);
  }
  return value;
}

async function signIn(
  device: Device,
  target: LiveTarget,
  options: { peer?: boolean; continuationToken?: string } = {}
): Promise<string> {
  const issued = await requestSyntheticMonitorSignIn({
    http: target.http,
    apiOrigin: target.apiOrigin,
    apiPathPrefix: API_PATH_PREFIX,
    token: requireSecret('SYNTHETIC_MONITOR_TOKEN'),
    ...options,
    callbackUrl: `${target.webOrigin}${SSO_CALLBACK_PATH}`,
  });
  await device.view.navigate(issued.redirectUrl);
  await journeyBrowser(device, target).waitForNavigation(
    (url) => new URL(url).pathname !== SSO_CALLBACK_PATH,
    JOURNEY_WAIT_MS
  );
  await confirmSignedIn(device.driver);
  return issued.continuationToken;
}

function markSynthetic(device: Device, target: LiveTarget): Promise<void> {
  return markLiveDeviceSynthetic({
    http: target.http,
    apiOrigin: target.apiOrigin,
    token: requireSecret('SYNTHETIC_MONITOR_TOKEN'),
    evaluate: (script) => device.view.evaluate(script),
    now: wallWait.now,
    sleep: wallWait.sleep,
    timeoutMs: JOURNEY_WAIT_MS,
  });
}

type Browsing = {
  readonly hostView: () => Device['view'];
  readonly host: JourneyHost;
  readonly record: JourneyStepRecorder;
  evidence(id: string, cause: unknown): Promise<string | null>;
  close(): Promise<void>;
};

type FailureFlag = { failed: boolean };

async function openLiveDevice(
  target: LiveTarget,
  devices: LiveDevices,
  access: JourneyAccess
): Promise<void> {
  const opened = await openDevice(target);
  devices.host = opened;
  devices.shown = opened;
  await prepareCriticalJourneyAccess({
    access,
    launch: () => opened.driver.launch(),
    waitForTabShell: () => atTabShell(opened.driver),
    signIn: async () => {
      await signIn(opened, target);
    },
    markSynthetic: () => markSynthetic(opened, target),
  });
}

async function ensureHost(
  target: LiveTarget,
  devices: LiveDevices
): Promise<Device> {
  if (devices.host === null) await openLiveDevice(target, devices, 'anonymous');
  return requireDevice(devices.host, 'device');
}

const SLOW_ACT_MS = 15_000;

async function timedAct(
  devices: LiveDevices,
  device: Device,
  gestures: JourneyGestures,
  name: string
): Promise<void> {
  const started = wallClock.now();
  try {
    await actOnLiveDevice(devices, device, gestures, name);
  } finally {
    const tookMs = wallClock.now() - started;
    if (tookMs > SLOW_ACT_MS)
      console.error(
        `journey act ${name} took ${String(Math.round(tookMs / 1000))}s`
      );
  }
}

function liveScreenOpenings(
  target: LiveTarget,
  devices: LiveDevices
): Pick<JourneyHost, 'reopenEachScreen'> {
  return {
    reopenEachScreen: async () => {
      const { appScreenPaths } = await import(
        '@libs/runtime-harness-ts/app-screen-paths'
      );
      return measureScreenOpenings(
        await ensureHost(target, devices),
        target.webOrigin,
        appScreenPaths()
      );
    },
  };
}

function liveActs(
  target: LiveTarget,
  devices: LiveDevices,
  captureBoard: ReturnType<typeof createJourneyBoardCapture> | undefined
): Pick<JourneyHost, 'act' | 'actAsGuest'> {
  return {
    act: async (name, gestures) => {
      const current = await ensureHost(target, devices);
      await timedAct(devices, current, gestures, name);
      await captureBoard?.(current.view, name);
    },
    actAsGuest: async (name, gestures) => {
      const current = requireDevice(devices.guest, 'guest');
      await timedAct(devices, current, gestures, name);
      await captureBoard?.(current.view, name);
    },
  };
}

function liveDeviceControls(
  target: LiveTarget,
  devices: LiveDevices
): Pick<
  JourneyHost,
  'spaceLink' | 'openLink' | 'openGuest' | 'offline' | 'online' | 'reopen'
> {
  return {
    spaceLink: async () =>
      spaceLinkFromLocation(
        await readLocation(requireDevice(devices.host, 'device').view)
      ),
    openLink: (link) =>
      navigateLiveDevice(
        devices,
        requireDevice(devices.host, 'device'),
        new URL(link, target.webOrigin).href
      ),
    openGuest: (link) => openGuestDevice(target, devices, link),
    offline: async () => {
      await emulateOffline(requireDevice(devices.host, 'device').view);
    },
    online: async () => {
      await requireDevice(devices.host, 'device').view.cdp(
        'Network.emulateNetworkConditions',
        {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        }
      );
    },
    reopen: () =>
      navigateLiveDevice(devices, requireDevice(devices.host, 'device')),
  };
}

function liveJourneyHost(
  target: LiveTarget,
  devices: LiveDevices,
  cleanups: Map<string, JourneyGestures>,
  captureBoard?: ReturnType<typeof createJourneyBoardCapture>
): JourneyHost {
  const peer = liveJourneyPeerDevice(
    target,
    devices,
    (device, continuationToken) =>
      signIn(device, target, {
        peer: true,
        ...(continuationToken === undefined ? {} : { continuationToken }),
      }),
    (device) => markSynthetic(device, target)
  );
  return {
    runId: RUN_ID,
    now: () => Promise.resolve(wallClock.now()),
    elapse: wallWait.sleep,
    get browser() {
      return devices.host === null
        ? null
        : journeyBrowser(devices.host, target);
    },
    showsPuzzleAnswers: false,
    open: (access) => openLiveDevice(target, devices, access),
    openAndChooseSettings: () => measureAppOpening(target, devices),
    ...liveScreenOpenings(target, devices),
    peerDevice: peer,
    openPeer: peer.open,
    ...liveActs(target, devices, captureBoard),
    ...liveDeviceControls(target, devices),
    defer: (key, cleanup) => {
      cleanups.set(key, cleanup);
    },
    settle: (key) => {
      cleanups.delete(key);
    },
  };
}

async function printBrowserState(devices: LiveDevices): Promise<void> {
  const details: string[] = [];
  const summaries: string[] = [];
  for (const [name, current] of [
    ['host', devices.host],
    ['peer', devices.guest],
    ...devices.previousPeers.map(
      (device, index) => [`earlier peer ${index + 1}`, device] as const
    ),
  ] as const) {
    if (current !== null) {
      const storage = await readBrowserStorageEvidence(
        (script) => current.view.evaluate(script),
        wallTimers
      );
      summaries.push(`browser failure storage (${name}): ${String(storage)}`);
    }
    const layout = await current?.view
      .evaluate(BROWSER_FAILURE_LAYOUT)
      .catch((error: unknown) => {
        summaries.push(
          `browser failure geometry error (${name}): ${String(error)}`
        );
        return null;
      });
    if (layout !== null && layout !== undefined)
      summaries.push(`browser failure geometry (${name}): ${String(layout)}`);
    const html = await current?.driver
      .snapshotHtml()
      .catch((error: unknown) => {
        summaries.push(
          `browser failure snapshot error (${name}): ${String(error)}`
        );
        return null;
      });
    if (typeof html === 'string')
      summaries.push(
        `browser failure state (${name}): ${browserFailureSummary(html)}`
      );
    if (current !== null) {
      const transport = [...current.network];
      const responses = await readSyncResponseEvidence(current.view, transport);
      details.push(
        `browser failure transport (${name}): ${[...transport, ...responses].join('\n')}`
      );
      details.push(
        `browser failure console (${name}): ${current.console.slice(-40).join('\n')}`
      );
    }
  }
  console.error(browserFailureLog(details, summaries));
}

async function closeBrowsing(
  devices: LiveDevices,
  cleanups: Map<string, JourneyGestures>,
  failureFlag: FailureFlag
): Promise<void> {
  let failure: unknown = null;
  try {
    const host = devices.host;
    if (host !== null) {
      failure = await runLiveCleanups(devices, cleanups, async (key, error) => {
        console.error(`cleanup ${key} failed: ${String(error)}`);
        if (!failureFlag.failed)
          await printBrowserState(devices).catch(() => undefined);
      });
      await host.close();
    }
  } finally {
    const peers = [...devices.previousPeers, devices.guest];
    const closed = await Promise.allSettled(
      peers.map((device) => device?.close())
    );
    for (const result of closed)
      if (result.status === 'rejected') failure ??= result.reason;
  }
  if (failure === null) return;
  if (!failureFlag.failed) throw failure;
  console.error(
    `cleanup after the failed step also failed: ${String(failure)}`
  );
}

function browsing(
  target: LiveTarget,
  scenarioId: string,
  store: ObjectStore | null
): Browsing {
  const devices: LiveDevices = {
    host: null,
    guest: null,
    shown: null,
    previousPeers: [],
  };
  const cleanups = new Map<string, JourneyGestures>();
  const failureFlag: FailureFlag = { failed: false };
  return {
    hostView: () => requireDevice(devices.host, 'device').view,
    host: liveJourneyHost(
      target,
      devices,
      cleanups,
      process.env['JOURNEY_CAPTURE_VIEWPORT'] && store
        ? createJourneyBoardCapture(scenarioId, store)
        : undefined
    ),
    record: createJourneyStepRecorder(
      scenarioId,
      store,
      () => (devices.shown ?? devices.host)?.view ?? null
    ),
    evidence: async (id, cause) => {
      failureFlag.failed = true;
      await printBrowserState(devices);
      const device = devices.shown ?? devices.host;
      return device === null
        ? Promise.resolve(null)
        : saveEvidence(id, device, cause, target.http);
    },
    close: () => closeBrowsing(devices, cleanups, failureFlag),
  };
}

type LiveScenario = LiveWorld & {
  readonly browsing: Browsing;
  readonly cleanups: (() => Promise<void>)[];
};

async function disposeScenario(w: LiveScenario): Promise<void> {
  let failure: unknown = null;
  try {
    await w.browsing.close();
  } finally {
    for (const cleanup of w.cleanups.reverse()) {
      try {
        await cleanup();
      } catch (error) {
        failure ??= error;
      }
    }
  }
  if (failure !== null) throw failure;
}

function refuseBrowserJourney(member: string): never {
  throw new Error(
    `this feature opens a browser (journey.${member}): take it off BROWSER_FREE_FEATURES in apps/product-ts/scripts/health.ts`
  );
}

function refusedJourneyHost(): JourneyHost {
  return {
    get runId() {
      return refuseBrowserJourney('runId');
    },
    now: () => refuseBrowserJourney('now'),
    elapse: () => refuseBrowserJourney('elapse'),
    get browser() {
      return refuseBrowserJourney('browser');
    },
    get showsPuzzleAnswers() {
      return refuseBrowserJourney('showsPuzzleAnswers');
    },
    open: () => refuseBrowserJourney('open'),
    openAndChooseSettings: () => refuseBrowserJourney('openAndChooseSettings'),
    reopenEachScreen: () => refuseBrowserJourney('reopenEachScreen'),
    get peerDevice() {
      return refuseBrowserJourney('peerDevice');
    },
    openPeer: () => refuseBrowserJourney('openPeer'),
    act: () => refuseBrowserJourney('act'),
    actAsGuest: () => refuseBrowserJourney('actAsGuest'),
    spaceLink: () => refuseBrowserJourney('spaceLink'),
    openLink: () => refuseBrowserJourney('openLink'),
    openGuest: () => refuseBrowserJourney('openGuest'),
    offline: () => refuseBrowserJourney('offline'),
    online: () => refuseBrowserJourney('online'),
    reopen: () => refuseBrowserJourney('reopen'),
    defer: () => refuseBrowserJourney('defer'),
    settle: () => refuseBrowserJourney('settle'),
  };
}

export function browserFreeJourney(): JourneyHost {
  return new Proxy(refusedJourneyHost(), {
    get: (_target, key) => refuseBrowserJourney(String(key)),
  });
}

export function useLiveWorld(target?: LiveTarget): void {
  const env = envFile(process.env['SECRETS_ENV']?.trim() || 'dev');
  const deployed = envOrigins(env);
  const origins: EnvOrigins =
    target === undefined
      ? deployed
      : { ...deployed, web: target.webOrigin, api: target.apiOrigin };
  const http = withFreshConnections(createGlobalHttpClient());
  const store =
    process.env['JOURNEY_CAPTURE_STEPS'] === '1'
      ? createNodeFsObjectStore({
          rootDir: EVIDENCE_DIR,
          fs: wallNodeFs(),
          layout: 'tree',
        })
      : null;
  setWorld<LiveScenario>({
    create: (ctx) => {
      const scenario = browsing(
        target ?? {
          webOrigin: origins.web,
          apiOrigin: origins.api,
          googleAuthorizationOrigin: 'https://accounts.google.com',
          oauthCallbackOrigin: oauthCallbackOrigin(env),
          http,
        },
        ctx.testId,
        store
      );
      const cleanups: (() => Promise<void>)[] = [];
      return Promise.resolve({
        ctx,
        hostView: scenario.hostView,
        env,
        origins,
        http,
        memo: new Map(),
        cleanups,
        afterwards: (cleanup) => {
          cleanups.push(cleanup);
        },
        journey:
          process.env['LIVE_BROWSER'] === '0'
            ? browserFreeJourney()
            : scenario.host,
        browsing: scenario,
      });
    },
    failed: async (w, cause) => {
      const dir = await w.browsing.evidence(w.ctx.testId, cause);
      if (dir !== null) console.error(`evidence: ${dir}`);
    },
    ...(store === null
      ? {}
      : { record: (w, step, run) => w.browsing.record(step, run) }),
    dispose: disposeScenario,
  });
}
