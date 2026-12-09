import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import type {
  JourneyGestures,
  JourneyHost,
} from '@libs/runtime-harness-ts/journey-types';
import { stopMultiplayerSpace } from '@libs/runtime-harness-ts/multiplayer-search-recovery';
import { parseFeature } from '@pkgs/gherkin-shared-ts/parse';
import { matchStep } from '@pkgs/gherkin-shared-ts/registry';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import './steps/index';

const uri = 'specs/journeys/multiplayer-game.feature';
const path = resolve(import.meta.dirname, '../../..', uri);

type Device = 'host' | 'guest';

const SEARCHES = new Set([
  'establishMultiplayerSearch',
  'startMultiplayerSearch',
]);

function unusedDriver(): Driver {
  const unused = (): never => {
    throw new Error('the multiplayer journey does not use this');
  };
  return {
    kind: 'unused',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: unused,
  };
}

function quietJourneyHost(clock: {
  now: number;
}): Omit<JourneyHost, 'act' | 'actAsGuest' | 'defer' | 'settle'> {
  const unused = (): never => {
    throw new Error('the multiplayer journey does not use this');
  };
  return {
    runId: 'cleanup',
    now: async () => clock.now,
    elapse: async (ms) => {
      clock.now += ms;
    },
    browser: null,
    showsPuzzleAnswers: false,
    open: async () => undefined,
    openAndChooseSettings: unused,
    reopenEachScreen: unused,
    openPeer: async () => undefined,
    peerDevice: {
      spaceLink: unused,
      reopen: unused,
      offline: unused,
      online: unused,
      anotherSignedInDevice: unused,
    },
    spaceLink: unused,
    openLink: unused,
    openGuest: unused,
    offline: async () => undefined,
    online: async () => undefined,
    reopen: unused,
  };
}

function recorder(searched: Set<Device>, guestActs: JourneyGestures[]) {
  return (device: Device) =>
    async (name: string, gestures: JourneyGestures): Promise<void> => {
      if (SEARCHES.has(name)) searched.add(device);
      if (device === 'guest') guestActs.push(gestures);
    };
}

function retirement(
  cleanups: Map<string, JourneyGestures>,
  guestActs: JourneyGestures[]
): () => Promise<Set<Device>> {
  return async () => {
    const devices = new Set<Device>();
    guestActs.length = 0;
    for (const cleanup of cleanups.values()) {
      if (cleanup === stopMultiplayerSpace) devices.add('host');
      else await cleanup(unusedDriver());
    }
    if (guestActs.includes(stopMultiplayerSpace)) devices.add('guest');
    return devices;
  };
}

function recordingHost(): {
  readonly host: JourneyHost;
  readonly searched: Set<Device>;
  readonly retired: () => Promise<Set<Device>>;
} {
  const searched = new Set<Device>();
  const cleanups = new Map<string, JourneyGestures>();
  const guestActs: JourneyGestures[] = [];
  const record = recorder(searched, guestActs);
  const host: JourneyHost = {
    ...quietJourneyHost({ now: 0 }),
    act: record('host'),
    actAsGuest: record('guest'),
    defer: (key, cleanup) => {
      cleanups.set(key, cleanup);
    },
    settle: (key) => {
      cleanups.delete(key);
    },
  };
  return { host, searched, retired: retirement(cleanups, guestActs) };
}

// regression: abandoned-journey-search-takes-next-match
test('every multiplayer journey retires the searches it starts', async () => {
  const { scenarios } = parseFeature(await Bun.file(path).text(), uri);
  expect(scenarios.length).toBeGreaterThan(0);
  for (const scenario of scenarios) {
    const { host, searched, retired } = recordingHost();
    for (const step of scenario.steps) {
      const found = matchStep(step.text);
      if (found.kind !== 'match')
        throw new Error(`${uri}:${step.line} ${step.text} is not bound`);
      await found.definition.body({ journey: host }, ...found.args);
    }
    expect(searched.size, scenario.name).toBeGreaterThan(0);
    const cleaned = await retired();
    for (const device of searched)
      expect(cleaned.has(device), `${scenario.name}: ${device}`).toBe(true);
  }
});
